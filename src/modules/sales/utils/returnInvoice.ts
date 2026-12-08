// Facture de retour / d'échange (générée côté client à chaque retour traité)
export interface ReturnInvoiceItem {
  product_name?: string;
  quantity: number;
  unit_price?: number | string;
  total?: number | string;
}

export interface ReturnInvoiceData {
  return_number?: string;
  credit_note_number?: string | null;
  invoice_number?: string | null;      // facture de la vente d'origine
  customer_name?: string | null;
  user_name?: string | null;           // utilisateur qui a fait l'opération
  date?: string | Date | null;
  currency?: string;
  total_amount: number | string;
  refund_amount?: number | string | null;
  refund_method?: string | null;
  items: ReturnInvoiceItem[];
  pharmacyName?: string;
  branchName?: string;
  exchange?: {
    new_product_name?: string;
    new_quantity?: number;
    new_unit_price?: number;
    new_total?: number;
    difference?: number;
    exchange_invoice_number?: string | null;
  } | null;
}

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const money = (v: unknown, cur = 'FC') =>
  `${Number(v || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${esc(cur)}`;

export function buildReturnInvoiceHtml(d: ReturnInvoiceData): string {
  const cur = d.currency || 'FC';
  const isExchange = !!d.exchange;
  const when = d.date ? new Date(d.date) : new Date();
  const rows = d.items
    .map((i) => `<tr><td>${esc(i.product_name)}</td><td>${i.quantity}</td><td>${money(i.unit_price, cur)}</td><td>${money(i.total ?? Number(i.unit_price || 0) * i.quantity, cur)}</td></tr>`)
    .join('');
  const ex = d.exchange;
  const exchangeBlock = ex
    ? `<h3>Produit remis au client</h3>
       <table><thead><tr><th>Produit</th><th>Quantité</th><th>Prix unitaire</th><th>Montant</th></tr></thead>
       <tbody><tr><td>${esc(ex.new_product_name)}</td><td>${ex.new_quantity ?? ''}</td><td>${money(ex.new_unit_price, cur)}</td><td>${money(ex.new_total, cur)}</td></tr></tbody></table>
       <p class="total">${(ex.difference ?? 0) > 0 ? 'Complément payé par le client' : (ex.difference ?? 0) < 0 ? 'Différence rendue au client' : 'Échange à valeur égale'} : ${money(Math.abs(ex.difference ?? 0), cur)}</p>
       ${ex.exchange_invoice_number ? `<p>Facture de la nouvelle vente : <b>${esc(ex.exchange_invoice_number)}</b></p>` : ''}`
    : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${isExchange ? 'Facture d’échange' : 'Facture de retour'} ${esc(d.return_number)}</title>
<style>body{font:14px Arial,sans-serif;padding:32px;color:#222}h1{text-align:center;margin-bottom:4px}h2{text-align:center;margin:0 0 16px;font-weight:normal;color:#555}
table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f3f4f6}
.total{text-align:right;font-size:18px;font-weight:bold;margin-top:16px}.meta{line-height:1.8}.foot{margin-top:32px;color:#777;font-size:12px}</style></head><body>
<h1>${esc(d.pharmacyName || '')}</h1><h2>${esc(d.branchName || '')}</h2>
<h1>${isExchange ? 'FACTURE D’ÉCHANGE' : 'FACTURE DE RETOUR'}</h1>
<p class="meta"><b>N° retour :</b> ${esc(d.return_number)}${d.credit_note_number ? ` &nbsp; <b>Note de crédit :</b> ${esc(d.credit_note_number)}` : ''}<br>
<b>Date :</b> ${when.toLocaleDateString('fr-FR')} à ${when.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}<br>
<b>Client :</b> ${esc(d.customer_name || 'Client de passage')}<br>
<b>Facture d’origine :</b> ${esc(d.invoice_number || '—')}<br>
<b>Opération effectuée par :</b> ${esc(d.user_name || '—')}</p>
<h3>Produit(s) retourné(s)</h3>
<table><thead><tr><th>Produit</th><th>Quantité</th><th>Prix unitaire</th><th>Montant</th></tr></thead><tbody>${rows}</tbody></table>
<p class="total">Total retourné : ${money(d.total_amount, cur)}</p>
${d.refund_amount != null && !isExchange ? `<p class="total">Montant remboursé : ${money(d.refund_amount, cur)}${d.refund_method ? ` (${esc(d.refund_method)})` : ''}</p>` : ''}
${exchangeBlock}
<p class="foot">Document justificatif de ${isExchange ? 'l’échange' : 'retour'} de marchandise.</p>
<script>window.onload=function(){window.print()}</script></body></html>`;
}

/** Ouvre la facture dans une fenêtre d'impression. Retourne false si le navigateur bloque la fenêtre. */
export function printReturnInvoice(data: ReturnInvoiceData): boolean {
  const popup = window.open('', '_blank', 'width=820,height=900');
  if (!popup) return false;
  popup.document.write(buildReturnInvoiceHtml(data));
  popup.document.close();
  return true;
}
