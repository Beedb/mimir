import { downloadBlob } from '@/core/import-export/backup';

export function downloadJson(data: unknown, filename: string, pretty = true) {
  downloadBlob(new Blob([JSON.stringify(data, null, pretty ? 2 : 0)], { type: 'application/json' }), filename);
}
