import { CaseItem } from '../types';

export const DEFAULT_CASES: CaseItem[] = [
  {
    id: 'claim-1042',
    caseNumber: 'Claim #1042',
    address: '123 Main St',
    status: 'In Progress',
  },
  {
    id: 'claim-1051',
    caseNumber: 'Claim #1051',
    address: '456 Oak Ave',
    status: 'In Progress',
  },
  {
    id: 'claim-1068',
    caseNumber: 'Claim #1068',
    address: '789 Pine Rd',
    status: 'In Progress',
  },
];

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function formatHistoryDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const month = MONTHS[date.getMonth()];
  const day = date.getDate();
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${month} ${day}, ${year} · ${hours}:${mins}`;
}

export function formatDateOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const month = MONTHS[date.getMonth()];
  const day = date.getDate();
  const year = date.getFullYear();
  return `${month} ${day}, ${year}`;
}
