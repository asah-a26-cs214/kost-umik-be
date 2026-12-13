function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatRupiah(amount) {
  if (!Number.isFinite(Number(amount))) return '';
  return `Rp${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(amount))}`;
}

export function buildRoomShareMeta(room, property, canonicalUrl) {
  const propertyName = property?.name?.trim() || 'Kost Umik Susi';
  const title = `Kamar ${room.code} (${room.room_type}) | ${propertyName}`;

  const parts = [];
  const priceText = formatRupiah(room.price_monthly);
  if (priceText) parts.push(`${priceText} per bulan.`);

  const detailSegments = [`Tipe ${room.room_type}`];
  if (room.house) detailSegments.push(`rumah ${room.house}`);
  detailSegments.push(room.has_ac ? 'ber-AC' : 'tanpa AC');
  parts.push(`${detailSegments.join(', ')}.`);

  const facilityNames = Array.isArray(room.facilities)
    ? room.facilities.map((f) => (typeof f === 'string' ? f : f?.name)).filter(Boolean)
    : [];
  if (facilityNames.length > 0) {
    parts.push(`Fasilitas: ${facilityNames.join(', ')}.`);
  }

  const description = parts.join(' ');
  const photos = Array.isArray(room.photos) ? room.photos : [];
  const imageUrl = photos.find((p) => p?.is_cover)?.url || photos[0]?.url || '';

  return {
    siteName: propertyName,
    title,
    description,
    imageUrl,
    canonicalUrl,
  };
}

export function buildCatalogShareMeta(property, rooms, canonicalUrl) {
  const propertyName = property?.name?.trim() || 'Kost Umik Susi';
  const availableCount = Array.isArray(rooms)
    ? rooms.filter((r) => r.status === 'available').length
    : 0;
  const address = property?.address?.trim() || 'Area Kampus UPN Surabaya';
  const title = `Katalog Kamar | ${propertyName}`;
  const description = `${propertyName} — ${address}. ${availableCount} kamar tersedia. Lihat foto, harga, fasilitas, dan hubungi pengelola via WhatsApp.`;

  let imageUrl = '';
  if (Array.isArray(rooms)) {
    for (const room of rooms) {
      const cover = room.photos?.find((p) => p?.is_cover)?.url || room.photos?.[0]?.url;
      if (cover) {
        imageUrl = cover;
        break;
      }
    }
  }

  return {
    siteName: propertyName,
    title,
    description,
    imageUrl,
    canonicalUrl,
  };
}

export function renderShareHtml({ siteName, title, description, imageUrl, canonicalUrl }) {
  const safeSiteName = escapeHtml(siteName || 'Kost Umik Susi');
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeUrl = escapeHtml(canonicalUrl);
  const safeImage = imageUrl ? escapeHtml(imageUrl) : '';
  const twitterCard = safeImage ? 'summary_large_image' : 'summary';

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDescription}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="id_ID" />
    <meta property="og:site_name" content="${safeSiteName}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDescription}" />
    <meta property="og:url" content="${safeUrl}" />
${safeImage ? `    <meta property="og:image" content="${safeImage}" />\n    <meta property="og:image:alt" content="${safeTitle}" />\n` : ''}    <meta name="twitter:card" content="${twitterCard}" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDescription}" />
${safeImage ? `    <meta name="twitter:image" content="${safeImage}" />\n` : ''}    <link rel="canonical" href="${safeUrl}" />
  </head>
  <body>
    <main>
      <h1>${safeTitle}</h1>
      <p>${safeDescription}</p>
      <p><a href="${safeUrl}">Buka halaman di ${safeSiteName}</a></p>
    </main>
  </body>
</html>`;
}
