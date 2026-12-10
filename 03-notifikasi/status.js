export const STATUS = {
  diajukan: {
    label: 'Diajukan',
    bolehKe: ['diproses', 'ditolak'],
  },
  diproses: {
    label: 'Sedang Diproses',
    bolehKe: ['selesai', 'ditolak'],
  },
  selesai: {
    label: 'Selesai',
    bolehKe: [],
  },
  ditolak: {
    label: 'Ditolak',
    bolehKe: [],
  },
};

export function statusValid(status) {
  return typeof status === 'string' && Object.hasOwn(STATUS, status);
}

export function bisaBerubah(statusLama, statusBaru) {
  if (!statusValid(statusLama) || !statusValid(statusBaru)) return false;
  if (statusLama === statusBaru) return true;
  return STATUS[statusLama].bolehKe.includes(statusBaru);
}

export function tampil(surat) {
  const statusInfo = STATUS[surat.status] ?? { label: surat.status };
  return {
    ...surat,
    status_label: statusInfo.label,
  };
}