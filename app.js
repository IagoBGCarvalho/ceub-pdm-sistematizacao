(() => {
  "use strict";

  // =========================================================================
  // Configuração da API e Estado Global
  // =========================================================================

  const API_URL = "https://script.google.com/macros/s/AKfycbzz6DLGbZHHhiC92CghKcfHs-ibkCpcIYQDLqcFsdqXL2zb-4xyDkERLV8SqaSqrLuGUg/exec";
  const STORAGE_KEY_APELIDO = "kmemdia_apelido";
  const DEFAULT_APELIDO = "mobi-iago";
  const MS_PER_DAY = 86400000;

  const SEVERITY = {
    EM_DIA: 1,
    ATENCAO: 2,
    VENCIDO: 3
  };

  const state = {
    apelido: localStorage.getItem(STORAGE_KEY_APELIDO) || DEFAULT_APELIDO,
    veiculo: null,
    manutencoes: [],
    currentView: "home", // "home" | "list" | "create" | "edit"
    editingId: null,
    deletingItem: null,
    isLoading: false,
    isSubmitting: false
  };

  // =========================================================================
  // Referências de DOM
  // =========================================================================

  const dom = {
    toastContainer: document.getElementById("toast-container"),

    // Views
    viewHome: document.getElementById("view-home"),
    viewList: document.getElementById("view-list"),
    viewForm: document.getElementById("view-form"),

    // Home
    btnTrocarVeiculo: document.getElementById("btn-trocar-veiculo"),
    homeLoading: document.getElementById("home-loading"),
    homeError: document.getElementById("home-error"),
    homeErrorTitle: document.getElementById("home-error-title"),
    homeErrorDesc: document.getElementById("home-error-desc"),
    btnRetryLoad: document.getElementById("btn-retry-load"),
    btnOpenVehicleFromError: document.getElementById("btn-open-vehicle-from-error"),
    homeContent: document.getElementById("home-content"),

    vehicleModel: document.getElementById("vehicle-model"),
    vehicleApelido: document.getElementById("vehicle-apelido"),
    vehicleUpdated: document.getElementById("vehicle-updated"),
    odometerValue: document.getElementById("odometer-value"),
    formOdometer: document.getElementById("form-odometer"),
    inputNovoKm: document.getElementById("input-novo-km"),
    btnAtualizarKm: document.getElementById("btn-atualizar-km"),

    countVencidos: document.getElementById("count-vencidos"),
    countAtencao: document.getElementById("count-atencao"),
    countEmDia: document.getElementById("count-em-dia"),
    btnVerManutencoes: document.getElementById("btn-ver-manutencoes"),
    summaryCards: document.querySelectorAll("[data-goto='list']"),

    // Listagem
    btnNovaHeader: document.getElementById("btn-nova-manutencao-header"),
    listCount: document.getElementById("list-count"),
    listLoading: document.getElementById("list-loading"),
    maintenanceList: document.getElementById("maintenance-list"),
    listEmpty: document.getElementById("list-empty"),
    btnEmptyAdd: document.getElementById("btn-empty-add"),

    // Formulário (Cadastro / Edição)
    btnFormBack: document.getElementById("btn-form-back"),
    formPageTitle: document.getElementById("form-page-title"),
    formPageSubtitle: document.getElementById("form-page-subtitle"),
    formMaintenance: document.getElementById("form-maintenance"),
    fieldId: document.getElementById("field-id"),
    fieldComponente: document.getElementById("field-componente"),
    fieldKmUltima: document.getElementById("field-km-ultima"),
    kmUltimaWarning: document.getElementById("km-ultima-warning"),
    fieldDataUltima: document.getElementById("field-data-ultima"),
    fieldVidaKm: document.getElementById("field-vida-km"),
    fieldVidaMeses: document.getElementById("field-vida-meses"),
    formErrorBanner: document.getElementById("form-error-banner"),
    btnFormSubmit: document.getElementById("btn-form-submit"),
    btnFormCancel: document.getElementById("btn-form-cancel"),

    // Bottom Navigation
    navItems: document.querySelectorAll(".bottom-nav__item"),

    // Modal Exclusão
    modalDelete: document.getElementById("modal-delete"),
    modalDeleteDesc: document.getElementById("modal-delete-desc"),
    btnConfirmDelete: document.getElementById("btn-confirm-delete"),
    btnCancelDelete: document.getElementById("btn-cancel-delete"),

    // Modal Veículo
    modalVehicle: document.getElementById("modal-vehicle"),
    btnCloseVehicleModal: document.getElementById("btn-close-vehicle-modal"),
    vehicleTabs: document.querySelectorAll("[data-vehicle-tab]"),
    formLoadVehicle: document.getElementById("form-load-vehicle"),
    inputLoadApelido: document.getElementById("input-load-apelido"),
    loadVehicleError: document.getElementById("load-vehicle-error"),
    btnSubmitLoadVehicle: document.getElementById("btn-submit-load-vehicle"),
    formCreateVehicle: document.getElementById("form-create-vehicle"),
    inputCreateApelido: document.getElementById("input-create-apelido"),
    inputCreateModelo: document.getElementById("input-create-modelo"),
    inputCreateAno: document.getElementById("input-create-ano"),
    inputCreateKm: document.getElementById("input-create-km"),
    createVehicleError: document.getElementById("create-vehicle-error"),
    btnSubmitCreateVehicle: document.getElementById("btn-submit-create-vehicle")
  };

  // =========================================================================
  // Utilitários de Data, Número e Formatação
  // =========================================================================

  function normalizeApelido(value) {
    return String(value || "").trim().toLowerCase();
  }

  function formatNumberBR(value) {
    return new Intl.NumberFormat("pt-BR").format(Math.round(Number(value) || 0));
  }

  /**
   * Faz parse de "YYYY-MM-DD" em horário local para evitar deslocamento UTC.
   */
  function parseLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== "string") return null;
    const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const ano = Number(match[1]);
    const mes = Number(match[2]);
    const dia = Number(match[3]);
    const date = new Date(ano, mes - 1, dia);
    if (
      date.getFullYear() !== ano ||
      date.getMonth() !== mes - 1 ||
      date.getDate() !== dia
    ) {
      return null;
    }
    return date;
  }

  /**
   * Soma meses a uma data local preservando o último dia válido do mês destino.
   */
  function addMonthsLocal(date, months) {
    const targetMonthIndex = date.getMonth() + months;
    const targetYear = date.getFullYear() + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
    const lastDayOfTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
    const day = Math.min(date.getDate(), lastDayOfTargetMonth);
    return new Date(targetYear, normalizedMonth, day);
  }

  function getTodayLocal() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function formatDateBR(dateStr) {
    const date = parseLocalDate(dateStr);
    if (!date) return "—";
    const d = String(date.getDate()).padStart(2, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const y = date.getFullYear();
    return `${d}/${m}/${y}`;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text ?? "");
    return div.innerHTML;
  }

  // =========================================================================
  // Regra de Negócio: Cálculo de Quilometragem, Tempo e Consolidação
  // =========================================================================

  function formatTempoRestante(diasRestantes) {
    const absDias = Math.abs(diasRestantes);
    if (diasRestantes < 0) {
      if (absDias >= 30) {
        const meses = Math.floor(absDias / 30);
        return `Vencido há ${meses} ${meses === 1 ? "mês" : "meses"}`;
      }
      return `Vencido há ${absDias} ${absDias === 1 ? "dia" : "dias"}`;
    }
    if (diasRestantes === 0) {
      return "Vence hoje";
    }
    if (diasRestantes >= 30) {
      const meses = Math.floor(diasRestantes / 30);
      return `${meses} ${meses === 1 ? "mês restante" : "meses restantes"}`;
    }
    return `${diasRestantes} ${diasRestantes === 1 ? "dia restante" : "dias restantes"}`;
  }

  function evaluateMaintenance(item, kmAtual) {
    const kmUltima = Number(item.km_na_ultima_troca) || 0;
    const vidaKm = Number(item.vida_util_km) || 0;
    const vidaMeses = Number(item.vida_util_meses) || 0;
    const dataUltima = parseLocalDate(item.data_ultima_troca);

    // 1. Monitoramento por Quilometragem
    let severidadeKm = 0;
    let proximaTrocaKm = null;
    let kmRestante = null;
    let usoKm = null;
    let kmText = "";
    let kmOverdue = false;

    if (vidaKm > 0) {
      proximaTrocaKm = kmUltima + vidaKm;
      kmRestante = proximaTrocaKm - kmAtual;
      usoKm = ((kmAtual - kmUltima) / vidaKm) * 100;

      if (kmRestante <= 0) {
        severidadeKm = SEVERITY.VENCIDO;
        kmOverdue = true;
        kmText = `${formatNumberBR(kmRestante)} km (vencido)`;
      } else if (kmRestante <= 1000) {
        severidadeKm = SEVERITY.ATENCAO;
        kmText = `${formatNumberBR(kmRestante)} km restantes`;
      } else {
        severidadeKm = SEVERITY.EM_DIA;
        kmText = `${formatNumberBR(kmRestante)} km restantes`;
      }
    }

    // 2. Monitoramento por Tempo
    let severidadeTempo = 0;
    let dataProximaTroca = null;
    let diasRestantes = null;
    let usoTempo = null;
    let tempoText = "";
    let tempoOverdue = false;

    if (vidaMeses > 0 && dataUltima) {
      const hoje = getTodayLocal();
      dataProximaTroca = addMonthsLocal(dataUltima, vidaMeses);
      diasRestantes = Math.ceil((dataProximaTroca.getTime() - hoje.getTime()) / MS_PER_DAY);

      const totalMs = dataProximaTroca.getTime() - dataUltima.getTime();
      const elapsedMs = hoje.getTime() - dataUltima.getTime();
      usoTempo = totalMs > 0 ? (elapsedMs / totalMs) * 100 : 100;

      if (diasRestantes <= 0) {
        severidadeTempo = SEVERITY.VENCIDO;
        tempoOverdue = true;
      } else if (diasRestantes <= 60) {
        severidadeTempo = SEVERITY.ATENCAO;
      } else {
        severidadeTempo = SEVERITY.EM_DIA;
      }

      tempoText = formatTempoRestante(diasRestantes);
    }

    // 3. Consolidação ("O que vencer primeiro")
    const severidadeFinal = Math.max(severidadeKm, severidadeTempo, SEVERITY.EM_DIA);

    let statusLabel = "Em dia";
    let statusTone = "success";
    if (severidadeFinal === SEVERITY.VENCIDO) {
      statusLabel = "Vencido";
      statusTone = "danger";
    } else if (severidadeFinal === SEVERITY.ATENCAO) {
      statusLabel = "Atenção";
      statusTone = "warning";
    }

    // Percentual visual da barra de progresso (0% a 100%)
    let rawProgress = 0;
    if (usoKm !== null && usoTempo !== null) {
      rawProgress = Math.max(usoKm, usoTempo);
    } else if (usoKm !== null) {
      rawProgress = usoKm;
    } else if (usoTempo !== null) {
      rawProgress = usoTempo;
    }
    const progressPercent = clamp(rawProgress, 0, 100);

    return {
      ...item,
      proximaTrocaKm,
      kmRestante,
      usoKm,
      kmText,
      kmOverdue,
      dataProximaTroca,
      diasRestantes,
      usoTempo,
      tempoText,
      tempoOverdue,
      severidadeKm,
      severidadeTempo,
      severidadeFinal,
      statusLabel,
      statusTone,
      progressPercent
    };
  }

  function getEvaluatedSortedMaintenances() {
    if (!state.veiculo) return [];
    const kmAtual = Number(state.veiculo.km_atual) || 0;

    return state.manutencoes
      .map((item) => evaluateMaintenance(item, kmAtual))
      .sort((a, b) => {
        if (b.severidadeFinal !== a.severidadeFinal) {
          return b.severidadeFinal - a.severidadeFinal;
        }
        const aKm = a.kmRestante !== null ? a.kmRestante : Infinity;
        const bKm = b.kmRestante !== null ? b.kmRestante : Infinity;
        if (aKm !== bKm) {
          return aKm - bKm;
        }
        const aDias = a.diasRestantes !== null ? a.diasRestantes : Infinity;
        const bDias = b.diasRestantes !== null ? b.diasRestantes : Infinity;
        return aDias - bDias;
      });
  }

  // =========================================================================
  // Comunicação com API (Google Apps Script)
  // =========================================================================

  async function apiGetVehicle(apelido) {
    const url = `${API_URL}?apelido=${encodeURIComponent(apelido)}`;
    const response = await fetch(url, { method: "GET" });
    if (!response.ok) {
      throw new Error(`Erro HTTP ${response.status} ao consultar servidor.`);
    }
    return response.json();
  }

  async function apiPost(payload) {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      throw new Error(`Erro HTTP ${response.status} ao enviar dados.`);
    }
    return response.json();
  }

  // =========================================================================
  // Feedback Visual (Toast e Loading)
  // =========================================================================

  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast toast--${type}`;
    toast.textContent = message;
    dom.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 200ms ease";
      setTimeout(() => toast.remove(), 220);
    }, 3200);
  }

  function setButtonLoading(button, isLoading, loadingText) {
    if (!button) return;
    if (isLoading) {
      if (!button.dataset.originalText) {
        button.dataset.originalText = button.textContent.trim();
      }
      button.disabled = true;
      button.textContent = loadingText;
    } else {
      button.disabled = false;
      if (button.dataset.originalText) {
        button.textContent = button.dataset.originalText;
      }
    }
  }

  // =========================================================================
  // Navegação SPA
  // =========================================================================

  function navigateTo(view, options = {}) {
    if ((view === "create" || view === "edit") && !state.veiculo) {
      showToast("Carregue ou cadastre um veículo antes de adicionar manutenções.", "warning");
      openVehicleModal("load");
      return;
    }

    state.currentView = view;

    dom.viewHome.hidden = view !== "home";
    dom.viewList.hidden = view !== "list";
    dom.viewForm.hidden = view !== "create" && view !== "edit";

    if (view === "create") {
      prepareCreateForm();
    } else if (view === "edit") {
      prepareEditForm(options.itemId);
    }

    // Atualizar estado da Bottom Navigation
    const activeNav = view === "edit" ? "list" : view;
    dom.navItems.forEach((btn) => {
      const isActive = btn.dataset.nav === activeNav;
      btn.classList.toggle("bottom-nav__item--active", isActive);
      if (isActive) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // =========================================================================
  // Renderização das Telas
  // =========================================================================

  function renderAll() {
    renderHome();
    renderList();
  }

  function renderHome() {
    if (state.isLoading) {
      dom.homeLoading.hidden = false;
      dom.homeError.hidden = true;
      dom.homeContent.hidden = true;
      return;
    }

    dom.homeLoading.hidden = true;

    if (!state.veiculo) {
      dom.homeContent.hidden = true;
      dom.homeError.hidden = false;
      return;
    }

    dom.homeError.hidden = true;
    dom.homeContent.hidden = false;

    const v = state.veiculo;
    const anoText = v.ano ? ` (${v.ano})` : "";
    dom.vehicleModel.textContent = `${v.modelo}${anoText}`;
    dom.vehicleApelido.textContent = `@${v.apelido}`;
    dom.vehicleUpdated.textContent = `Última atualização: ${formatDateBR(v.ultima_atualizacao)}`;
    dom.odometerValue.textContent = formatNumberBR(v.km_atual);

    const evaluated = getEvaluatedSortedMaintenances();
    let vencidos = 0;
    let atencao = 0;
    let emDia = 0;

    evaluated.forEach((item) => {
      if (item.severidadeFinal === SEVERITY.VENCIDO) vencidos++;
      else if (item.severidadeFinal === SEVERITY.ATENCAO) atencao++;
      else emDia++;
    });

    dom.countVencidos.textContent = String(vencidos);
    dom.countAtencao.textContent = String(atencao);
    dom.countEmDia.textContent = String(emDia);
  }

  function renderList() {
    if (state.isLoading) {
      dom.listLoading.hidden = false;
      dom.maintenanceList.innerHTML = "";
      dom.listEmpty.hidden = true;
      return;
    }

    dom.listLoading.hidden = true;

    const evaluated = getEvaluatedSortedMaintenances();
    const total = evaluated.length;
    dom.listCount.textContent = `${total} ${total === 1 ? "manutenção" : "manutenções"}`;

    if (total === 0) {
      dom.maintenanceList.innerHTML = "";
      dom.listEmpty.hidden = false;
      return;
    }

    dom.listEmpty.hidden = true;

    dom.maintenanceList.innerHTML = evaluated
      .map((item) => {
        const kmHtml = item.kmText
          ? `<p class="maint-card__km ${item.kmOverdue ? "maint-card__km--danger" : ""}">${escapeHtml(item.kmText)}</p>`
          : "";

        const tempoHtml = item.tempoText
          ? `<p class="maint-card__time ${item.tempoOverdue ? "maint-card__time--danger" : ""}">${escapeHtml(item.tempoText)}</p>`
          : "";

        return `
          <article class="maint-card" data-id="${escapeHtml(item.id)}">
            <h2 class="maint-card__title">${escapeHtml(item.componente)}</h2>

            <span class="status-badge status-badge--${item.statusTone}">
              <span class="status-badge__dot" aria-hidden="true"></span>
              ${escapeHtml(item.statusLabel)}
            </span>

            <div class="progress-track" role="progressbar" aria-valuenow="${Math.round(item.progressPercent)}" aria-valuemin="0" aria-valuemax="100" aria-label="Uso de ${escapeHtml(item.componente)}">
              <div class="progress-fill progress-fill--${item.statusTone}" style="width: ${item.progressPercent.toFixed(1)}%"></div>
            </div>

            <div class="maint-card__metrics">
              ${kmHtml}
              ${tempoHtml}
            </div>

            <div class="maint-card__actions">
              <button type="button" class="btn btn--secondary" data-action="edit" data-id="${escapeHtml(item.id)}">
                Editar
              </button>
              <button type="button" class="btn btn--danger-outline" data-action="delete" data-id="${escapeHtml(item.id)}">
                Excluir
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  // =========================================================================
  // Carregamento Inicial e Troca de Veículo
  // =========================================================================

  async function loadVehicleData(apelido, { silent = false } = {}) {
    const normalized = normalizeApelido(apelido) || DEFAULT_APELIDO;
    state.isLoading = true;
    renderAll();

    try {
      const data = await apiGetVehicle(normalized);

      if (!data.ok) {
        state.veiculo = null;
        state.manutencoes = [];
        dom.homeErrorTitle.textContent = data.not_found
          ? `Veículo "@${normalized}" não encontrado`
          : "Erro ao carregar dados";
        dom.homeErrorDesc.textContent = data.error || "Tente novamente ou selecione outro veículo.";
        if (!silent) {
          showToast(data.error || "Veículo não encontrado.", "error");
        }
        return data;
      }

      state.apelido = data.veiculo.apelido;
      state.veiculo = data.veiculo;
      state.manutencoes = Array.isArray(data.manutencoes) ? data.manutencoes : [];
      localStorage.setItem(STORAGE_KEY_APELIDO, state.apelido);
      return data;
    } catch (err) {
      state.veiculo = null;
      state.manutencoes = [];
      dom.homeErrorTitle.textContent = "Falha de conexão";
      dom.homeErrorDesc.textContent = "Verifique sua internet e tente novamente.";
      if (!silent) {
        showToast("Erro de rede ao carregar os dados.", "error");
      }
      return { ok: false, error: err.message };
    } finally {
      state.isLoading = false;
      renderAll();
    }
  }

  // =========================================================================
  // Atualização Rápida do Hodômetro (Home)
  // =========================================================================

  async function handleUpdateOdometer(event) {
    event.preventDefault();
    if (!state.veiculo || state.isSubmitting) return;

    const rawValue = dom.inputNovoKm.value.trim();
    const novoKm = Number(rawValue);

    if (rawValue === "" || Number.isNaN(novoKm) || novoKm < 0) {
      showToast("Informe uma quilometragem válida (maior ou igual a 0).", "warning");
      dom.inputNovoKm.focus();
      return;
    }

    state.isSubmitting = true;
    setButtonLoading(dom.btnAtualizarKm, true, "Salvando...");

    try {
      const result = await apiPost({
        action: "update_km",
        veiculo_id: state.veiculo.veiculo_id,
        km_atual: novoKm
      });

      if (!result.ok) {
        showToast(result.error || "Não foi possível atualizar o hodômetro.", "error");
        return;
      }

      state.veiculo.km_atual = Number(result.km_atual);
      state.veiculo.ultima_atualizacao = result.ultima_atualizacao || getTodayISO();
      dom.inputNovoKm.value = "";
      renderAll();
      showToast("Hodômetro atualizado com sucesso!", "success");
    } catch (err) {
      showToast("Erro de conexão ao atualizar hodômetro.", "error");
    } finally {
      state.isSubmitting = false;
      setButtonLoading(dom.btnAtualizarKm, false);
    }
  }

  // =========================================================================
  // Formulário de Cadastro e Edição (Create / Update)
  // =========================================================================

  function hideFormError() {
    dom.formErrorBanner.hidden = true;
    dom.formErrorBanner.textContent = "";
  }

  function showFormError(message) {
    dom.formErrorBanner.textContent = message;
    dom.formErrorBanner.hidden = false;
  }

  function checkKmUltimaWarning() {
    if (!state.veiculo) {
      dom.kmUltimaWarning.hidden = true;
      return;
    }
    const val = dom.fieldKmUltima.value.trim();
    if (val === "") {
      dom.kmUltimaWarning.hidden = true;
      return;
    }
    const kmUltima = Number(val);
    const kmAtual = Number(state.veiculo.km_atual) || 0;
    if (!Number.isNaN(kmUltima) && kmUltima > kmAtual) {
      dom.kmUltimaWarning.textContent = `Atenção: o km da última troca (${formatNumberBR(kmUltima)} km) está maior que o hodômetro atual (${formatNumberBR(kmAtual)} km).`;
      dom.kmUltimaWarning.hidden = false;
    } else {
      dom.kmUltimaWarning.hidden = true;
    }
  }

  function prepareCreateForm() {
    state.editingId = null;
    dom.formMaintenance.reset();
    dom.fieldId.value = "";
    dom.formPageTitle.textContent = "Nova Manutenção";
    dom.formPageSubtitle.textContent = "Defina os intervalos e mantenha tudo em dia.";
    dom.btnFormSubmit.textContent = "Salvar Manutenção";
    dom.btnFormSubmit.dataset.originalText = "Salvar Manutenção";
    hideFormError();
    dom.kmUltimaWarning.hidden = true;
  }

  function prepareEditForm(itemId) {
    const item = state.manutencoes.find((m) => String(m.id) === String(itemId));
    if (!item) {
      showToast("Manutenção não encontrada.", "error");
      navigateTo("list");
      return;
    }

    state.editingId = String(item.id);
    dom.fieldId.value = String(item.id);
    dom.fieldComponente.value = item.componente || "";
    dom.fieldKmUltima.value = item.km_na_ultima_troca ?? "";
    dom.fieldDataUltima.value = item.data_ultima_troca || "";
    dom.fieldVidaKm.value = item.vida_util_km ?? "";
    dom.fieldVidaMeses.value = item.vida_util_meses ?? "";

    dom.formPageTitle.textContent = "Editar Manutenção";
    dom.formPageSubtitle.textContent = "Atualize os dados da última troca.";
    dom.btnFormSubmit.textContent = "Salvar Alterações";
    dom.btnFormSubmit.dataset.originalText = "Salvar Alterações";
    hideFormError();
    checkKmUltimaWarning();
  }

  async function handleSubmitMaintenance(event) {
    event.preventDefault();
    if (!state.veiculo || state.isSubmitting) return;

    hideFormError();

    const componente = dom.fieldComponente.value.trim();
    const kmUltimaRaw = dom.fieldKmUltima.value.trim();
    const kmUltima = kmUltimaRaw === "" ? 0 : Number(kmUltimaRaw);
    const dataUltima = dom.fieldDataUltima.value.trim();
    const vidaKmRaw = dom.fieldVidaKm.value.trim();
    const vidaKm = vidaKmRaw === "" ? 0 : Number(vidaKmRaw);
    const vidaMesesRaw = dom.fieldVidaMeses.value.trim();
    const vidaMeses = vidaMesesRaw === "" ? 0 : Number(vidaMesesRaw);
    const kmAtual = Number(state.veiculo.km_atual) || 0;

    // Validações obrigatórias e prevenção de erros
    if (!componente) {
      showFormError("Informe o nome do componente.");
      dom.fieldComponente.focus();
      return;
    }

    if (Number.isNaN(kmUltima) || kmUltima < 0) {
      showFormError("O km na última troca deve ser um número maior ou igual a zero.");
      dom.fieldKmUltima.focus();
      return;
    }

    if (Number.isNaN(vidaKm) || vidaKm < 0 || Number.isNaN(vidaMeses) || vidaMeses < 0) {
      showFormError("Os valores de vida útil devem ser maiores ou iguais a zero.");
      return;
    }

    if (vidaKm === 0 && vidaMeses === 0) {
      showFormError("Informe a vida útil em km, em meses ou ambos (ao menos um deve ser maior que 0).");
      dom.fieldVidaKm.focus();
      return;
    }

    if (vidaMeses > 0 && !parseLocalDate(dataUltima)) {
      showFormError("Informe a data da última troca para monitorar a vida útil em meses.");
      dom.fieldDataUltima.focus();
      return;
    }

    if (kmUltima > kmAtual) {
      checkKmUltimaWarning();
      showFormError(
        `O km na última troca (${formatNumberBR(kmUltima)} km) não pode ser maior que o hodômetro atual (${formatNumberBR(kmAtual)} km). Atualize o hodômetro na tela inicial primeiro.`
      );
      dom.fieldKmUltima.focus();
      return;
    }

    const isEditing = Boolean(state.editingId);
    const payload = {
      action: isEditing ? "update" : "create",
      veiculo_id: state.veiculo.veiculo_id,
      componente,
      km_na_ultima_troca: kmUltima,
      data_ultima_troca: dataUltima,
      vida_util_km: vidaKm,
      vida_util_meses: vidaMeses
    };

    if (isEditing) {
      payload.id = state.editingId;
    }

    state.isSubmitting = true;
    setButtonLoading(dom.btnFormSubmit, true, "Salvando...");

    try {
      const result = await apiPost(payload);

      if (!result.ok) {
        showFormError(result.error || "Não foi possível salvar a manutenção.");
        showToast(result.error || "Erro ao salvar manutenção.", "error");
        return;
      }

      if (isEditing) {
        const idx = state.manutencoes.findIndex((m) => String(m.id) === String(state.editingId));
        if (idx !== -1) {
          state.manutencoes[idx] = {
            ...state.manutencoes[idx],
            componente,
            km_na_ultima_troca: kmUltima,
            data_ultima_troca: dataUltima,
            vida_util_km: vidaKm,
            vida_util_meses: vidaMeses
          };
        }
        showToast("Manutenção atualizada com sucesso!", "success");
      } else {
        if (result.registro) {
          state.manutencoes.push(result.registro);
        } else {
          await loadVehicleData(state.apelido, { silent: true });
        }
        showToast("Manutenção cadastrada com sucesso!", "success");
      }

      renderAll();
      navigateTo("list");
    } catch (err) {
      showFormError("Erro de conexão ao salvar. Tente novamente.");
      showToast("Erro de rede ao salvar manutenção.", "error");
    } finally {
      state.isSubmitting = false;
      setButtonLoading(dom.btnFormSubmit, false);
    }
  }

  // =========================================================================
  // Modal de Confirmação de Exclusão (Delete)
  // =========================================================================

  function openDeleteModal(itemId) {
    const item = state.manutencoes.find((m) => String(m.id) === String(itemId));
    if (!item) return;

    state.deletingItem = item;
    dom.modalDeleteDesc.textContent = `Deseja realmente excluir '${item.componente}'? Esta ação não pode ser desfeita.`;
    dom.modalDelete.hidden = false;
    dom.btnCancelDelete.focus();
  }

  function closeDeleteModal() {
    if (state.isSubmitting) return;
    state.deletingItem = null;
    dom.modalDelete.hidden = true;
  }

  async function handleConfirmDelete() {
    if (!state.veiculo || !state.deletingItem || state.isSubmitting) return;

    const targetId = String(state.deletingItem.id);
    state.isSubmitting = true;
    setButtonLoading(dom.btnConfirmDelete, true, "Excluindo...");
    dom.btnCancelDelete.disabled = true;

    try {
      const result = await apiPost({
        action: "delete",
        veiculo_id: state.veiculo.veiculo_id,
        id: targetId
      });

      if (!result.ok) {
        showToast(result.error || "Não foi possível excluir a manutenção.", "error");
        return;
      }

      state.manutencoes = state.manutencoes.filter((m) => String(m.id) !== targetId);
      state.deletingItem = null;
      dom.modalDelete.hidden = true;
      renderAll();
      showToast("Manutenção excluída com sucesso!", "success");
    } catch (err) {
      showToast("Erro de conexão ao excluir manutenção.", "error");
    } finally {
      state.isSubmitting = false;
      setButtonLoading(dom.btnConfirmDelete, false);
      dom.btnCancelDelete.disabled = false;
    }
  }

  // =========================================================================
  // Modal de Troca / Cadastro de Veículo (Multi-usuário leve)
  // =========================================================================

  function switchVehicleTab(tabName) {
    dom.vehicleTabs.forEach((btn) => {
      const active = btn.dataset.vehicleTab === tabName;
      btn.classList.toggle("segmented-tabs__btn--active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    dom.formLoadVehicle.hidden = tabName !== "load";
    dom.formCreateVehicle.hidden = tabName !== "create";
    dom.loadVehicleError.hidden = true;
    dom.createVehicleError.hidden = true;
  }

  function openVehicleModal(initialTab = "load") {
    switchVehicleTab(initialTab);
    dom.inputLoadApelido.value = state.apelido || DEFAULT_APELIDO;
    dom.formCreateVehicle.reset();
    dom.inputCreateAno.value = String(new Date().getFullYear());
    dom.modalVehicle.hidden = false;

    if (initialTab === "load") {
      dom.inputLoadApelido.focus();
    } else {
      dom.inputCreateApelido.focus();
    }
  }

  function closeVehicleModal() {
    if (state.isSubmitting) return;
    dom.modalVehicle.hidden = true;
  }

  async function handleLoadVehicleSubmit(event) {
    event.preventDefault();
    if (state.isSubmitting) return;

    dom.loadVehicleError.hidden = true;
    const apelido = normalizeApelido(dom.inputLoadApelido.value);

    if (!apelido) {
      dom.loadVehicleError.textContent = "Digite o apelido do veículo.";
      dom.loadVehicleError.hidden = false;
      dom.inputLoadApelido.focus();
      return;
    }

    state.isSubmitting = true;
    setButtonLoading(dom.btnSubmitLoadVehicle, true, "Carregando...");

    try {
      const data = await apiGetVehicle(apelido);

      if (!data.ok) {
        dom.loadVehicleError.textContent = data.not_found
          ? `Nenhum veículo encontrado com o apelido "${apelido}".`
          : (data.error || "Erro ao buscar veículo.");
        dom.loadVehicleError.hidden = false;
        return;
      }

      state.apelido = data.veiculo.apelido;
      state.veiculo = data.veiculo;
      state.manutencoes = Array.isArray(data.manutencoes) ? data.manutencoes : [];
      localStorage.setItem(STORAGE_KEY_APELIDO, state.apelido);

      dom.modalVehicle.hidden = true;
      renderAll();
      navigateTo("home");
      showToast(`Veículo @${state.apelido} carregado!`, "success");
    } catch (err) {
      dom.loadVehicleError.textContent = "Erro de conexão. Tente novamente.";
      dom.loadVehicleError.hidden = false;
    } finally {
      state.isSubmitting = false;
      setButtonLoading(dom.btnSubmitLoadVehicle, false);
    }
  }

  async function handleCreateVehicleSubmit(event) {
    event.preventDefault();
    if (state.isSubmitting) return;

    dom.createVehicleError.hidden = true;

    const apelido = normalizeApelido(dom.inputCreateApelido.value);
    const modelo = dom.inputCreateModelo.value.trim();
    const ano = Number(dom.inputCreateAno.value);
    const kmAtualRaw = dom.inputCreateKm.value.trim();
    const kmAtual = Number(kmAtualRaw);

    if (!apelido || /\s/.test(apelido)) {
      dom.createVehicleError.textContent = "Informe um apelido sem espaços (ex.: onix-ana).";
      dom.createVehicleError.hidden = false;
      dom.inputCreateApelido.focus();
      return;
    }

    if (!modelo) {
      dom.createVehicleError.textContent = "Informe o modelo do veículo.";
      dom.createVehicleError.hidden = false;
      dom.inputCreateModelo.focus();
      return;
    }

    if (Number.isNaN(ano) || ano < 1950 || ano > 2099) {
      dom.createVehicleError.textContent = "Informe um ano válido.";
      dom.createVehicleError.hidden = false;
      dom.inputCreateAno.focus();
      return;
    }

    if (kmAtualRaw === "" || Number.isNaN(kmAtual) || kmAtual < 0) {
      dom.createVehicleError.textContent = "Informe a quilometragem atual (maior ou igual a 0).";
      dom.createVehicleError.hidden = false;
      dom.inputCreateKm.focus();
      return;
    }

    state.isSubmitting = true;
    setButtonLoading(dom.btnSubmitCreateVehicle, true, "Salvando...");

    try {
      const result = await apiPost({
        action: "create_veiculo",
        apelido,
        modelo,
        ano,
        km_atual: kmAtual
      });

      if (!result.ok) {
        dom.createVehicleError.textContent = result.error || "Não foi possível cadastrar o veículo.";
        dom.createVehicleError.hidden = false;
        return;
      }

      state.veiculo = result.veiculo;
      state.apelido = result.veiculo.apelido;
      state.manutencoes = [];
      localStorage.setItem(STORAGE_KEY_APELIDO, state.apelido);

      dom.modalVehicle.hidden = true;
      renderAll();
      navigateTo("home");
      showToast(`Veículo @${state.apelido} cadastrado com sucesso!`, "success");
    } catch (err) {
      dom.createVehicleError.textContent = "Erro de conexão ao cadastrar veículo.";
      dom.createVehicleError.hidden = false;
    } finally {
      state.isSubmitting = false;
      setButtonLoading(dom.btnSubmitCreateVehicle, false);
    }
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================

  function bindEvents() {
    // Bottom Navigation
    dom.navItems.forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateTo(btn.dataset.nav);
      });
    });

    // Home
    dom.btnTrocarVeiculo.addEventListener("click", () => openVehicleModal("load"));
    dom.btnOpenVehicleFromError.addEventListener("click", () => openVehicleModal("load"));
    dom.btnRetryLoad.addEventListener("click", () => loadVehicleData(state.apelido));
    dom.formOdometer.addEventListener("submit", handleUpdateOdometer);
    dom.btnVerManutencoes.addEventListener("click", () => navigateTo("list"));
    dom.summaryCards.forEach((card) => {
      card.addEventListener("click", () => navigateTo("list"));
    });

    // Listagem
    dom.btnNovaHeader.addEventListener("click", () => navigateTo("create"));
    dom.btnEmptyAdd.addEventListener("click", () => navigateTo("create"));

    dom.maintenanceList.addEventListener("click", (event) => {
      const actionBtn = event.target.closest("[data-action]");
      if (!actionBtn) return;

      const { action, id } = actionBtn.dataset;
      if (action === "edit") {
        navigateTo("edit", { itemId: id });
      } else if (action === "delete") {
        openDeleteModal(id);
      }
    });

    // Formulário (Cadastro / Edição)
    dom.btnFormBack.addEventListener("click", () => navigateTo("list"));
    dom.btnFormCancel.addEventListener("click", () => navigateTo("list"));
    dom.fieldKmUltima.addEventListener("input", checkKmUltimaWarning);
    dom.formMaintenance.addEventListener("submit", handleSubmitMaintenance);

    // Modal Exclusão
    dom.btnCancelDelete.addEventListener("click", closeDeleteModal);
    dom.btnConfirmDelete.addEventListener("click", handleConfirmDelete);
    dom.modalDelete.addEventListener("click", (event) => {
      if (event.target === dom.modalDelete) closeDeleteModal();
    });

    // Modal Veículo
    dom.btnCloseVehicleModal.addEventListener("click", closeVehicleModal);
    dom.modalVehicle.addEventListener("click", (event) => {
      if (event.target === dom.modalVehicle) closeVehicleModal();
    });
    dom.vehicleTabs.forEach((btn) => {
      btn.addEventListener("click", () => switchVehicleTab(btn.dataset.vehicleTab));
    });
    dom.formLoadVehicle.addEventListener("submit", handleLoadVehicleSubmit);
    dom.formCreateVehicle.addEventListener("submit", handleCreateVehicleSubmit);

    // Fechar modais com Escape
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (!dom.modalDelete.hidden) closeDeleteModal();
      else if (!dom.modalVehicle.hidden) closeVehicleModal();
    });
  }

  // =========================================================================
  // Inicialização
  // =========================================================================

  function init() {
    bindEvents();
    navigateTo("home");
    loadVehicleData(state.apelido);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
