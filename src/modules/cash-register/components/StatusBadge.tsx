// src/modules/cash-register/components/StatusBadge.tsx
import type { CashOrderStatus } from '@/services/cashRegisterService';
import { STATUS_META } from '../cashUtils';

export default function StatusBadge({ status }: { status: CashOrderStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.waiting;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}
