// Ringkasan kelengkapan data kamar aktif non-simulasi untuk kartu Perlu perhatian (/api/admin/summary).

const STALE_DAYS_THRESHOLD = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const COMPLETENESS_REASON_LABELS = {
  no_photo: 'Belum ada foto',
  no_size: 'Ukuran belum diisi',
  no_facilities: 'Fasilitas belum diisi',
  stale: 'Belum diperbarui > 30 hari',
};

export function summarizeRoomCompleteness(rooms = [], now = new Date()) {
  const nowMs = now.getTime();
  const incomplete = [];

  for (const room of rooms) {
    if (!room || room.is_active === false || room.data_source === 'simulated') continue;

    const reasons = [];
    const photoCount = Number(room.photo_count ?? (Array.isArray(room.photos) ? room.photos.length : 0));
    if (photoCount <= 0) reasons.push('no_photo');

    const sizeNum = room.size_m2 === null || room.size_m2 === undefined ? null : Number(room.size_m2);
    if (sizeNum === null || !Number.isFinite(sizeNum) || sizeNum <= 0) {
      reasons.push('no_size');
    }

    const facCount = Number(
      room.facility_count ?? (Array.isArray(room.facilities) ? room.facilities.length : 0),
    );
    if (facCount <= 0) reasons.push('no_facilities');

    if (room.updated_at) {
      const updatedMs = Date.parse(room.updated_at);
      if (Number.isFinite(updatedMs) && (nowMs - updatedMs) / DAY_MS > STALE_DAYS_THRESHOLD) {
        reasons.push('stale');
      }
    }

    if (reasons.length > 0) {
      incomplete.push({
        id: room.id,
        code: room.code,
        room_type: room.room_type,
        verification_status: room.verification_status,
        reasons,
      });
    }
  }

  incomplete.sort(
    (a, b) =>
      b.reasons.length - a.reasons.length || String(a.code).localeCompare(String(b.code), 'id'),
  );

  return {
    total_incomplete: incomplete.length,
    rooms: incomplete,
  };
}
