
import {
  getAccounts,
  getCreditCards,
  getTransactions,
  getUserProfile
} from "../../services/firebase/firebase.js";

import { dateKeyInZone } from "../../utils/date.js";
import { escapeHtml } from "../../utils/dom.js";
import { currencyFormatter } from "../../utils/format.js";

import {
  PERIODS,
  buildMovements,
  categoryKey,
  expenseByCategory,
  filterMovements,
  listCategories,
  summarize
} from "./report.js";

const PAGE_SIZE = 100;

export async function mountTransactionsPage(user) {
  const root = document.querySelector("#movementsRoot");
  if (!root) return;

  const $ = (selector) => root.querySelector(selector);

  const periodSelect = $("#movPeriod");
  const typeSelect = $("#movType");
  const categorySelect = $("#movCategory");
  const applyButton = $("#movApply");

    const toggleFiltersButton = $("#movToggleFilters");
  const filtersSection = $("#movFilters");

  periodSelect.innerHTML = PERIODS.map(
    (period) =>
      `<option value="${period.value}">${period.label}</option>`
  ).join("");

  // Leituras independentes: se só uma falhar, o resto da tela continua funcionando.
  const failures = [];

  const read = async (label, load, fallback) => {
    try {
      return await load();
    } catch (error) {
      console.error(
        `[movimentações] falha ao ler ${label}:`,
        error?.code || "(sem código)",
        error
      );

      failures.push(label);
      return fallback;
    }
  };

  const [transactions, accounts, cards, profile] = await Promise.all([
    read("movimentações", () => getTransactions(user.uid), null),
    read("contas", () => getAccounts(user.uid), []),
    read("cartões", () => getCreditCards(user.uid), []),
    read("perfil", () => getUserProfile(user), null),
  ]);

  if (!root.isConnected) return;

  if (!transactions) {
    $("#movRows").innerHTML =
      '<tr><td colspan="4" class="empty-transactions">Não foi possível carregar suas movimentações. Veja o console (F12) para o motivo.</td></tr>';

    $("#movCount").textContent = "Erro ao carregar";
    $("#movCategoryList").innerHTML = "";
    return;
  }

  const money = currencyFormatter(profile?.currency);
  const today = dateKeyInZone(profile?.timeZone);

  const movements = buildMovements({
    transactions,
    cards,
    accounts
  });

  let visible = PAGE_SIZE;

  // Carrega as categorias disponíveis.
  categorySelect.innerHTML =
    '<option value="">Todas as categorias</option>' +
    listCategories(movements)
      .map(
        (category) =>
          `<option value="${escapeHtml(category.key)}">${escapeHtml(category.label)}</option>`
      )
      .join("");

  const plural = (n, one, many) =>
    `${n} ${n === 1 ? one : many}`;

  const signed = (value) =>
    value < 0
      ? `− ${money.format(Math.abs(value))}`
      : money.format(value);

  const formatDate = (date) =>
    new Date(`${date}T12:00:00`)
      .toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      })
      .replace(".", "");

  // Obtém os filtros selecionados.
  function currentFilters() {
    return {
      period: periodSelect.value,
      type: typeSelect.value,
      category: categorySelect.value,
      today
    };
  }

  // Renderiza os dados de acordo com os filtros.
  function render() {
    if (!root.isConnected) return;

    const filters = currentFilters();

    const filtered = filterMovements(movements, filters);
    const totals = summarize(filtered);

    // Resumo financeiro.
    $("#movResultLabel").textContent =
      totals.result < 0
        ? "Prejuízo do período"
        : "Lucro do período";

    $("#movResult").textContent = signed(totals.result);

    $("#movIncome").textContent = money.format(totals.income);

    $("#movIncomeCount").textContent = plural(
      totals.incomeCount,
      "lançamento",
      "lançamentos"
    );

    $("#movExpense").textContent = money.format(totals.expense);

    $("#movExpenseCount").textContent = plural(
      totals.expenseCount,
      "lançamento",
      "lançamentos"
    );

    const top = expenseByCategory(filtered)[0];

    $("#movTopName").textContent = top ? top.label : "—";

    $("#movTopFoot").textContent = top
      ? `${money.format(top.total)} · ${Math.round(top.share * 100)}% dos gastos`
      : "sem gastos no filtro";

    // Lista de movimentações.
    $("#movCount").textContent = filtered.length
      ? plural(filtered.length, "movimentação", "movimentações")
      : "Nenhuma movimentação";

    const note = $("#movNote");

    note.hidden = !totals.invoicePayments;

    note.textContent = totals.invoicePayments
      ? `${plural(totals.invoicePayments, "pagamento de fatura aparece", "pagamentos de fatura aparecem")} na lista, mas não entra nos totais: as compras do cartão já foram somadas nos gastos.`
      : "";

    const body = $("#movRows");

    if (!filtered.length) {
      body.innerHTML = `
        <tr>
          <td colspan="4" class="empty-transactions">
            ${movements.length
          ? "Nenhuma movimentação com esses filtros."
          : "Nenhuma movimentação registrada. Use “Nova movimentação” no painel para começar."
        }
          </td>
        </tr>
      `;
    } else {
      body.innerHTML = filtered
        .slice(0, visible)
        .map((item) => {
          const income = item.type === "income";

          const origin = item.invoicePayment
            ? `${item.origin} · pagamento de fatura`
            : item.origin;

          const valueClass = item.invoicePayment
            ? "value-muted"
            : income
              ? "value-positive"
              : "value-negative";

          return `
            <tr>
              <td>
                <span class="transaction-icon ${income ? "salary" : "market"}">
                  ${income ? "↙" : "↗"}
                </span>
                <span class="row-title">${escapeHtml(item.description)}</span>
                <small>${escapeHtml(origin)}</small>
              </td>

              <td>
                <span class="category-pill">${escapeHtml(item.category)}</span>
              </td>

              <td>${formatDate(item.date)}</td>

              <td class="${valueClass}">
                ${income ? "+" : "−"} ${money.format(item.amount)}
              </td>
            </tr>
          `;
        })
        .join("");
    }

    $("#movMore").hidden = filtered.length <= visible;

    // Gastos por categoria: respeita apenas o período.
    const periodOnly = filterMovements(movements, {
      period: filters.period,
      today
    });

    const rows = expenseByCategory(periodOnly);

    const selected = filters.category
      ? categoryKey(filters.category)
      : "";

    $("#movCategoryList").innerHTML = rows.length
      ? rows
        .map((row) => {
          const percent = Math.round(row.share * 100);

          return `
              <button
                type="button"
                class="category-row${row.key === selected ? " active" : ""}"
                data-category="${escapeHtml(row.key)}"
                aria-pressed="${row.key === selected}"
              >
                <span class="category-row-top">
                  <b>${escapeHtml(row.label)}</b>
                  <strong>${money.format(row.total)}</strong>
                </span>

                <span class="category-bar">
                  <i style="width:${Math.max(percent, 2)}%"></i>
                </span>

                <small>
                  ${plural(row.count, "lançamento", "lançamentos")} · ${percent}%
                </small>
              </button>
            `;
        })
        .join("")
      : '<p class="empty-transactions">Sem gastos neste período.</p>';
  }

  // Aplicar filtros somente quando clicar no botão.
  applyButton.addEventListener("click", () => {
    visible = PAGE_SIZE;
    render();
  });

// Abrir e fechar a seção de filtros.
toggleFiltersButton.addEventListener("click", () => {
  const isOpen = !filtersSection.hidden;

  filtersSection.hidden = isOpen;

  toggleFiltersButton.setAttribute(
    "aria-expanded",
    String(!isOpen)
  );
});

  // Limpar filtros.
  $("#movClear").addEventListener("click", () => {
    periodSelect.value = "all";
    typeSelect.value = "all";
    categorySelect.value = "";

    visible = PAGE_SIZE;
    render();
  });

  // Carregar mais movimentações.
  $("#movMore").addEventListener("click", () => {
    visible += PAGE_SIZE;
    render();
  });

  // Seleção direta de categoria pelo relatório.
  $("#movCategoryList").addEventListener("click", (event) => {
    const row = event.target.closest("[data-category]");

    if (!row) return;

    categorySelect.value =
      categorySelect.value === row.dataset.category
        ? ""
        : row.dataset.category;

    // Se a categoria escolhida for só de gasto,
    // não faz sentido esconder as despesas.
    if (typeSelect.value === "income") {
      typeSelect.value = "all";
    }

    visible = PAGE_SIZE;
    render();
  });

  // Renderização inicial.
  render();

  if (failures.length) {
    const note = $("#movNote");

    note.hidden = false;

    note.textContent =
      `Não foi possível ler: ${failures.join(", ")}. Os números podem estar incompletos. Veja o console (F12).`;
  }
}
