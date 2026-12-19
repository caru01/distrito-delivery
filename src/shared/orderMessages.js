import { normalizeUnicodeText } from './unicode.js';

export function formatCop(value) {
  const amount = Number(value);
  return `$${Math.round(Number.isFinite(amount) ? amount : 0).toLocaleString('es-CO')}`;
}

export function normalizeWhatsAppPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 10 ? `57${digits}` : digits;
}

// Los iconos se expresan como puntos de codigo para que ningun editor, servidor o
// proceso de build pueda reinterpretar sus bytes antes de llegar al navegador.
const WHATSAPP_ICONS = Object.freeze({
  burger: '\u{1F354}',
  delivery: '\u{1F69A}',
  store: '\u{1F3EA}',
  pin: '\u{1F4CD}',
  tracking: '\u{1F50E}',
  cart: '\u{1F6D2}',
  note: '\u{1F4DD}',
  card: '\u{1F4B3}',
  cash: '\u{1F4B5}',
  change: '\u{1F4B0}',
  bank: '\u{1F3E6}',
  celebrate: '\u{1F973}',
  heart: '\u2764\uFE0F',
});

export function normalizeWhatsAppMessage(value) {
  return normalizeUnicodeText(value);
}

export function createWhatsAppUrl(phone, message) {
  const normalizedMessage = normalizeWhatsAppMessage(message);
  // Usamos api.whatsapp.com/send directamente para evitar el redirect 302 de wa.me,
  // cuyo servidor corrompe emojis fuera del BMP (U+1F000+) convirtiéndolos en U+FFFD.
  return `https://api.whatsapp.com/send/?phone=${normalizeWhatsAppPhone(phone)}&text=${encodeURIComponent(normalizedMessage)}`;
}

function resolveItemNote(item) {
  if (!item || typeof item !== 'object') return '';
  const candidates = [item.notes, item.observations, item.observaciones, item.chef_user_note]
    .map((val) => String(val || '').trim())
    .filter(Boolean);
  const unique = [];
  for (const part of candidates) {
    if (unique.some((existing) => existing.toLowerCase().includes(part.toLowerCase()))) {
      continue;
    }
    const containedIdx = unique.findIndex((existing) => part.toLowerCase().includes(existing.toLowerCase()));
    if (containedIdx >= 0) {
      unique[containedIdx] = part;
    } else {
      unique.push(part);
    }
  }
  return unique.join(' \u2014 ');
}

function resolveOrderNote(customer = {}) {
  if (!customer || typeof customer !== 'object') return '';
  const candidates = [customer.comment, customer.notes, customer.observations, customer.observaciones]
    .map((val) => String(val || '').trim())
    .filter(Boolean);
  const unique = [];
  for (const part of candidates) {
    if (!unique.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      unique.push(part);
    }
  }
  return unique.join(' | ');
}

function paymentLines({ paymentMethod, cashAmount, change, transferBank }) {
  const isCash = String(paymentMethod || '').toLowerCase() === 'efectivo';
  const lines = [`*Medio de Pago:* ${WHATSAPP_ICONS.card} ${isCash ? 'Efectivo' : 'Transferencia'}`];
  if (isCash) {
    lines.push(`*Paga con:* ${WHATSAPP_ICONS.cash} ${formatCop(cashAmount)}`);
    lines.push(`*Cambio:* ${WHATSAPP_ICONS.change} ${formatCop(change)}`);
  } else if (transferBank) {
    lines.push(`*Banco:* ${transferBank}`);
  }
  return lines;
}

export function buildNewOrderWhatsAppMessage({
  orderId,
  customer = {},
  items = [],
  trackingUrl,
  subtotal = 0,
  deliveryFee = 0,
  total = 0,
  change = 0,
  restaurantName = 'Distric House',
}) {
  const orderNumber = String(orderId || 0).padStart(4, '0');
  const isDelivery = String(customer.deliveryType || '').toLowerCase() === 'domicilio';
  const cleanName = String(customer.name || '').trim();
  const lines = [
    `*NUEVA ORDEN (#${orderNumber})*`,
    '',
    `Hola *${restaurantName}*, soy *${cleanName}*, Me gustaría hacer un pedido.`,
    '',
    '*Datos del cliente*',
    `*Nombre*: ${cleanName}`,
    `*Teléfono*: ${customer.phone}`,
    `*Entrega:* ${isDelivery ? `${WHATSAPP_ICONS.delivery} A Domicilio` : `${WHATSAPP_ICONS.store} Recoger en local`}`,
    '',
  ];

  if (isDelivery) {
    lines.push(
      '*Entrega a domicilio*',
      `*Dirección:* ${String(customer.address || '').trim()}`,
      `*Barrio:* ${String(customer.barrio || '').trim()}`,
    );
    if (customer.apartment) lines.push(`*Apartamento:* ${String(customer.apartment).trim()}`);
    if (customer.tower) lines.push(`*Torre:* ${String(customer.tower).trim()}`);
    if (customer.floor) lines.push(`*Piso:* ${String(customer.floor).trim()}`);
    if (customer.reference && String(customer.reference).trim()) {
      lines.push(`*Referencia:* ${String(customer.reference).trim()}`);
    }
    lines.push(`*Rastrear pedido:* ${WHATSAPP_ICONS.tracking} ${trackingUrl}`);
  } else {
    lines.push(
      '*RECOGER EN LOCAL*',
      '',
      `${WHATSAPP_ICONS.pin} *${restaurantName}*`,
      'Tu pedido estará disponible para recoger en nuestro establecimiento.',
      `*Rastrear pedido:* ${WHATSAPP_ICONS.tracking} ${trackingUrl}`
    );
  }

  lines.push(
    '',
    '*Detalle del pedido*',
    '',
  );
  items.forEach((item) => {
    const quantity = Number(item.quantity || item.qty || 1);
    lines.push(`\u2022 ${quantity}x ${item.title || item.name || 'Producto'} \u2014 ${formatCop(Number(item.price || 0) * quantity)}`);
    const itemNote = resolveItemNote(item);
    if (itemNote) {
      lines.push(`   ${WHATSAPP_ICONS.note} _Observación: ${itemNote}_`);
    }
  });

  const generalNote = resolveOrderNote(customer);
  if (generalNote) {
    lines.push('', `${WHATSAPP_ICONS.note} *Notas / Observaciones:* ${generalNote}`);
  }

  lines.push('', ...paymentLines({
    paymentMethod: customer.paymentMethod,
    cashAmount: customer.cashAmount,
    change,
    transferBank: customer.transferBank === 'nequi' ? 'Nequi' : customer.transferBank ? 'Llave Bre-B' : '',
  }));
  if (isDelivery && Number(deliveryFee) > 0) lines.push(`*Domicilio:* ${formatCop(deliveryFee)}`);
  lines.push(
    `*Total a pagar:* ${formatCop(total || (Number(subtotal) + Number(deliveryFee)))}`,
    '',
    `*¡Gracias por elegir ${restaurantName}!* ${WHATSAPP_ICONS.heart}`,
  );
  return normalizeWhatsAppMessage(lines.join('\n'));
}

export function buildReadyOrderWhatsAppMessage({
  orderId, trackingUrl, restaurantName = 'Distric House', deliveryType,
  providerType, externalCompanyName, status,
}) {
  const orderNumber = String(orderId || 0).padStart(4, '0');
  const isPickup = String(deliveryType || '').toLowerCase() !== 'domicilio';
  if (isPickup) {
    return normalizeWhatsAppMessage([
      `${restaurantName}`,
      '',
      '¡Buenas noticias!',
      `Tu pedido *#${orderNumber}* ya está listo para recoger. ${WHATSAPP_ICONS.celebrate}`,
      '',
      'Puedes consultar el estado de tu pedido aquí:',
      '',
      `${WHATSAPP_ICONS.tracking} ${trackingUrl}`,
      '',
      `${WHATSAPP_ICONS.pin} Te esperamos en ${restaurantName}.`,
      '',
      `¡Gracias por elegirnos! ${WHATSAPP_ICONS.heart}`,
    ].join('\n'));
  }
  if (String(providerType || '').startsWith('external_')) {
    const alreadyDispatched = ['Entregado al operador externo', 'En camino', 'Entregado'].includes(status);
    return normalizeWhatsAppMessage([
      `${restaurantName}`,
      '',
      alreadyDispatched ? '¡Tu pedido ya salió!' : '¡Tu pedido ya tiene operador logístico!',
      '',
      `${WHATSAPP_ICONS.delivery} En esta ocasión tu pedido será entregado por nuestro operador logístico aliado${externalCompanyName ? ` ${externalCompanyName}` : ''}.`,
      alreadyDispatched ? 'Puedes consultar su avance por estados aquí:' : 'Te avisaremos en el seguimiento cuando salga hacia tu dirección.',
      '',
      `${WHATSAPP_ICONS.tracking} ${trackingUrl}`,
      '',
      `Gracias por elegir ${restaurantName} ${WHATSAPP_ICONS.heart}`,
    ].join('\n'));
  }
  return normalizeWhatsAppMessage([
    `${restaurantName}`,
    '',
    '¡Buenas noticias!',
    `Tu pedido *#${orderNumber}* está listo y pronto será entregado al domiciliario.`,
    '',
    'Puedes seguir su estado aquí:',
    '',
    `${WHATSAPP_ICONS.tracking} ${trackingUrl}`,
    '',
    `¡Gracias por elegirnos! ${WHATSAPP_ICONS.heart}`,
  ].join('\n'));
}
