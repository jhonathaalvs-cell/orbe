// Movimentos financeiros usados pelo dashboard e pela tela de Movimentações.

// Pagamento de fatura: baixa o saldo da conta, mas não é uma despesa nova.
export function isInvoicePayment(item) {
  return Boolean(item.sourceCardId);
}

// Compra no cartão é despesa na data da compra (parcelas contam na data da compra).
export function cardPurchaseMovements(cards) {
  return cards.flatMap((card) => (card.purchases || []).map((purchase) => ({
    id: `card-${card.id}-${purchase.id}`,
    type: "expense",
    description: purchase.installmentCount
      ? `${purchase.description} (${purchase.installmentNumber}/${purchase.installmentCount})`
      : purchase.description,
    amount: Number(purchase.amount) || 0,
    category: purchase.category,
    date: purchase.date,
    cardName: card.name,
  })));
}

// Movimentos que entram em receitas e despesas: o pagamento da fatura fica de fora.
export function countableMovements(transactions, cardMovements) {
  return [...transactions.filter((item) => !isInvoicePayment(item)), ...cardMovements];
}
