import { cardPurchaseMovements, isInvoicePayment } from "../../utils/movements.js";

export const PERIODS = [
  { value: "all", label: "Todo o período" },
  { value: "thisMonth", label: "Este mês" },
  { value: "lastMonth", label: "Mês passado" },
  { value: "last3", label: "Últimos 3 meses" },
  { value: "thisYear", label: "Este ano" },
];

const round2 = (value) => Math.round(value * 100) / 100;

// As categorias são digitadas pela pessoa: "Mercado" e "mercado " contam como a mesma.
export function categoryKey(name) {
  return String(name ?? "").trim().toLocaleLowerCase("pt-BR") || "sem categoria";
}

export function categoryLabel(name) {
  return String(name ?? "").trim() || "Sem categoria";
}

// Junta movimentações gravadas e compras de cartão em uma lista única, da mais recente para a mais antiga.
export function buildMovements({ transactions, cards, accounts }) {
  const accountName = (id) => accounts.find((account) => account.id === id)?.name || "Sem conta vinculada";
  const fromTransactions = transactions.map((item) => ({
    id: item.id,
    type: item.type,
    description: item.description,
    amount: Number(item.amount) || 0,
    category: categoryLabel(item.category),
    date: item.date,
    origin: accountName(item.accountId),
    invoicePayment: isInvoicePayment(item),
  }));
  const fromCards = cardPurchaseMovements(cards).map((item) => ({
    id: item.id,
    type: "expense",
    description: item.description,
    amount: item.amount,
    category: categoryLabel(item.category),
    date: item.date,
    origin: `Cartão ${item.cardName}`,
    invoicePayment: false,
  }));
  return [...fromTransactions, ...fromCards]
    .filter((item) => item.date)
    .sort((a, b) => b.date.localeCompare(a.date));
}

// Intervalo [from, to] em AAAA-MM-DD, ou null para "todo o período". today = AAAA-MM-DD.
export function periodRange(period, today) {
  const [year, month] = today.split("-").map(Number);
  const pad = (n) => String(n).padStart(2, "0");
  const start = (y, m) => { const d = new Date(Date.UTC(y, m - 1, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`; };
  const end = (y, m) => { const d = new Date(Date.UTC(y, m, 0)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  switch (period) {
    case "thisMonth": return { from: start(year, month), to: end(year, month) };
    case "lastMonth": return { from: start(year, month - 1), to: end(year, month - 1) };
    case "last3": return { from: start(year, month - 2), to: end(year, month) };
    case "thisYear": return { from: `${year}-01-01`, to: `${year}-12-31` };
    default: return null;
  }
}

export function filterMovements(movements, { period = "all", type = "all", category = "", today }) {
  const range = periodRange(period, today);
  const key = category ? categoryKey(category) : "";
  return movements.filter((item) =>
    (!range || (item.date >= range.from && item.date <= range.to))
    && (type === "all" || item.type === type)
    && (!key || categoryKey(item.category) === key));
}

// Totais do que entra e do que sai. Pagamento de fatura não soma (a compra já foi contada).
export function summarize(movements) {
  let income = 0; let expense = 0; let incomeCount = 0; let expenseCount = 0; let invoicePayments = 0;
  for (const item of movements) {
    if (item.invoicePayment) { invoicePayments += 1; continue; }
    if (item.type === "income") { income += item.amount; incomeCount += 1; }
    else { expense += item.amount; expenseCount += 1; }
  }
  income = round2(income); expense = round2(expense);
  return { income, expense, result: round2(income - expense), incomeCount, expenseCount, count: incomeCount + expenseCount, invoicePayments };
}

// Gastos agrupados por categoria, do maior para o menor.
export function expenseByCategory(movements) {
  const groups = new Map();
  for (const item of movements) {
    if (item.invoicePayment || item.type !== "expense") continue;
    const key = categoryKey(item.category);
    const group = groups.get(key) ?? { key, label: item.category, total: 0, count: 0 };
    group.total += item.amount; group.count += 1; groups.set(key, group);
  }
  const rows = [...groups.values()].map((group) => ({ ...group, total: round2(group.total) }));
  const sum = rows.reduce((acc, row) => acc + row.total, 0);
  return rows
    .map((row) => ({ ...row, share: sum ? row.total / sum : 0 }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"));
}

// Categorias que existem nas movimentações da pessoa (para o filtro), em ordem alfabética.
export function listCategories(movements) {
  const map = new Map();
  for (const item of movements) {
    if (item.invoicePayment) continue; // "Cartão de crédito" vem do pagamento da fatura, não é categoria da pessoa
    const key = categoryKey(item.category);
    if (!map.has(key)) map.set(key, { key, label: item.category });
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}
