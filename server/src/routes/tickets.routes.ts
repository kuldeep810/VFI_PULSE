import { Router } from 'express';
import { approveSchema, commentSchema, progressSchema, rejectSchema, submitSchema } from '@vfi/shared';
import { parse } from '../lib/http';
import { me } from '../middleware/auth';
import { jsonField, upload } from '../middleware/upload';
import * as svc from '../services/ticket.service';
import { storage } from '../services/storage.service';

export const ticketsRouter = Router();

const files = (req: any): Express.Multer.File[] => (Array.isArray(req.files) ? req.files : []);
const p = (v: string | string[] | undefined) => String(Array.isArray(v) ? v[0] : (v ?? ''));

ticketsRouter.get('/', async (req, res) => {
  res.json({ tickets: await svc.listTickets(me(req)) });
});

ticketsRouter.post('/', upload.array('files'), async (req, res) => {
  const body = jsonField(req.body) as any;
  const tickets = await svc.createTasks(me(req), body?.form ?? body, files(req), body?.draftId);
  res.status(201).json({ tickets });
});

ticketsRouter.get('/:id', async (req, res) => {
  res.json({ ticket: await svc.getTicket(me(req), p(req.params.id)) });
});

ticketsRouter.patch('/:id', async (req, res) => {
  res.json({ ticket: await svc.editTicket(me(req), p(req.params.id), req.body) });
});

ticketsRouter.post('/:id/start', async (req, res) => {
  res.json({ ticket: await svc.startTask(me(req), p(req.params.id)) });
});

ticketsRouter.post('/:id/progress', async (req, res) => {
  const { progress, note } = parse(progressSchema, req.body);
  res.json({ ticket: await svc.updateProgress(me(req), p(req.params.id), progress, note) });
});

ticketsRouter.post('/:id/comments', async (req, res) => {
  const { text } = parse(commentSchema, req.body);
  res.json({ ticket: await svc.addComment(me(req), p(req.params.id), text) });
});

ticketsRouter.post('/:id/attachments', upload.array('files'), async (req, res) => {
  res.json({ ticket: await svc.addAttachments(me(req), p(req.params.id), files(req)) });
});

ticketsRouter.post('/:id/submit', upload.array('files'), async (req, res) => {
  const { note } = parse(submitSchema, jsonField(req.body));
  res.json({ ticket: await svc.submitWork(me(req), p(req.params.id), note, files(req)) });
});

ticketsRouter.post('/:id/approve', async (req, res) => {
  const { remarks } = parse(approveSchema, req.body);
  res.json({ ticket: await svc.approveWork(me(req), p(req.params.id), remarks) });
});

ticketsRouter.post('/:id/reject', async (req, res) => {
  const { reason, instructions } = parse(rejectSchema, req.body);
  res.json({ ticket: await svc.rejectWork(me(req), p(req.params.id), reason, instructions) });
});

ticketsRouter.get('/:id/files/:fileId', async (req, res) => {
  const a = await svc.findAttachment(me(req), p(req.params.id), p(req.params.fileId));
  await storage.send(res, a.storageKey, a.name, a.mime);
});

export const activityRouter = Router();

activityRouter.get('/', async (req, res) => {
  const limit = Number(req.query.limit) || 8;
  const assigneeId = typeof req.query.assigneeId === 'string' ? req.query.assigneeId : undefined;
  const mine = req.query.mine === '1' || req.query.mine === 'true';
  res.json({ items: await svc.activityFeed(me(req), { limit, assigneeId, mine }) });
});
