import { useLocation } from 'react-router-dom';
import { paths } from './nav';
import { useSaved } from './saved';

/** The All Tickets link, with the filters that were last in use there. */
export function useTicketsPath() {
  const { pathname, search } = useLocation();
  const [last, setLast] = useSaved('tickets.filters', '', { memoryOnly: true });
  const current = pathname === paths.tickets ? search : last;
  if (current !== last) setLast(current);
  return paths.tickets + current;
}
