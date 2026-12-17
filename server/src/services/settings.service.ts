import { DEFAULT_SETTINGS, seqFromTicketNo, settingsSchema, type Settings } from '@vfi/shared';
import { SETTINGS_ID, SettingsModel, Ticket } from '../db/models';
import { badRequest, parse, toDTO } from '../lib/http';

export async function getSettings(): Promise<Settings> {
  const doc = await SettingsModel.findOneAndUpdate(
    { _id: SETTINGS_ID },
    { $setOnInsert: { _id: SETTINGS_ID, ...DEFAULT_SETTINGS } },
    { upsert: true, returnDocument: 'after', lean: true },
  );
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = toDTO<any>(doc);
  return rest as Settings;
}

/** Same rules as the prototype's settings action, including duplicate-safe ticket numbering. */
export async function updateSettings(input: unknown): Promise<Settings> {
  const patch = parse(settingsSchema, input);
  if (patch.nextSeq != null) {
    const prefixLatest = await Ticket.find({}, { ticketNo: 1 }).lean();
    const max = Math.max(0, ...prefixLatest.map((t) => seqFromTicketNo(t.ticketNo)));
    if (patch.nextSeq <= max) throw badRequest(`Next number must be greater than ${max} to avoid duplicates`);
  }
  if (patch.categories) {
    const seen = new Set<string>();
    for (const c of patch.categories) {
      const k = c.toLowerCase();
      if (seen.has(k)) throw badRequest(`Category "${c}" is listed twice`);
      seen.add(k);
    }
  }
  await getSettings();
  await SettingsModel.updateOne({ _id: SETTINGS_ID }, { $set: patch });
  return getSettings();
}

/** Atomically reserve `count` consecutive ticket sequence numbers. Returns the first one. */
export async function reserveSequence(count: number): Promise<{ first: number; settings: Settings }> {
  const settings = await getSettings();
  const before = await SettingsModel.findOneAndUpdate({ _id: SETTINGS_ID }, { $inc: { nextSeq: count } }, { returnDocument: 'before', lean: true });
  return { first: before!.nextSeq, settings };
}
