const SHEET_VEICULO = "Veiculo";
const SHEET_MANUTENCOES = "Manutencoes";

/**
 * Converte datas do Google Sheets para string YYYY-MM-DD.
 */
function formatDateValue(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  return value ? String(value).trim() : "";
}

/**
 * Normaliza o apelido para comparação consistente (minúsculo e sem espaços nas pontas).
 */
function normalizarApelido(apelido) {
  return String(apelido || "").trim().toLowerCase();
}

/**
 * Monta resposta JSON padrão.
 */
function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * READ: Busca um veículo pelo apelido (?apelido=mobi-iago) e retorna suas manutenções.
 */
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheetVeiculo = ss.getSheetByName(SHEET_VEICULO);
    const sheetManut = ss.getSheetByName(SHEET_MANUTENCOES);

    const apelidoBuscado = normalizarApelido((e && e.parameter && e.parameter.apelido) || "mobi-iago");

    const lastRowVeiculo = sheetVeiculo.getLastRow();
    if (lastRowVeiculo < 2) {
      return jsonResponse({ ok: false, not_found: true, error: "Nenhum veículo cadastrado." });
    }

    const veiculosRows = sheetVeiculo.getRange(2, 1, lastRowVeiculo - 1, 6).getValues();
    let veiculoEncontrado = null;

    for (let i = 0; i < veiculosRows.length; i++) {
      const r = veiculosRows[i];
      if (normalizarApelido(r[1]) === apelidoBuscado) {
        veiculoEncontrado = {
          veiculo_id: String(r[0]),
          apelido: String(r[1]),
          modelo: String(r[2]),
          ano: Number(r[3]),
          km_atual: Number(r[4]),
          ultima_atualizacao: formatDateValue(r[5])
        };
        break;
      }
    }

    if (!veiculoEncontrado) {
      return jsonResponse({ ok: false, not_found: true, error: "Veículo não encontrado." });
    }

    const lastRowManut = sheetManut.getLastRow();
    const manutencoes = [];

    if (lastRowManut >= 2) {
      const manutRows = sheetManut.getRange(2, 1, lastRowManut - 1, 7).getValues();
      for (let i = 0; i < manutRows.length; i++) {
        const r = manutRows[i];
        if (!r[1]) continue;
        if (String(r[0]) === veiculoEncontrado.veiculo_id) {
          manutencoes.push({
            veiculo_id: String(r[0]),
            id: String(r[1]),
            componente: String(r[2]),
            km_na_ultima_troca: Number(r[3]),
            data_ultima_troca: formatDateValue(r[4]),
            vida_util_km: Number(r[5]),
            vida_util_meses: Number(r[6])
          });
        }
      }
    }

    return jsonResponse({
      ok: true,
      veiculo: veiculoEncontrado,
      manutencoes: manutencoes
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

/**
 * WRITE: create_veiculo, update_km, create, update e delete.
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheetVeiculo = ss.getSheetByName(SHEET_VEICULO);
    const sheetManut = ss.getSheetByName(SHEET_MANUTENCOES);
    const hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");

    // 1. Cadastrar novo veículo (multi-usuário)
    if (payload.action === "create_veiculo") {
      const apelidoNovo = normalizarApelido(payload.apelido);
      if (!apelidoNovo || !payload.modelo) {
        return jsonResponse({ ok: false, error: "Apelido e modelo são obrigatórios." });
      }

      const lastRowV = sheetVeiculo.getLastRow();
      let maiorId = 0;

      if (lastRowV >= 2) {
        const rowsV = sheetVeiculo.getRange(2, 1, lastRowV - 1, 2).getValues();
        for (let i = 0; i < rowsV.length; i++) {
          if (normalizarApelido(rowsV[i][1]) === apelidoNovo) {
            return jsonResponse({ ok: false, error: "Este apelido já está em uso." });
          }
          const idNum = Number(rowsV[i][0]);
          if (!isNaN(idNum) && idNum > maiorId) {
            maiorId = idNum;
          }
        }
      }

      const novoVeiculoId = String(maiorId + 1);
      const novoVeiculo = {
        veiculo_id: novoVeiculoId,
        apelido: apelidoNovo,
        modelo: String(payload.modelo).trim(),
        ano: Number(payload.ano || new Date().getFullYear()),
        km_atual: Number(payload.km_atual || 0),
        ultima_atualizacao: hoje
      };

      sheetVeiculo.appendRow([
        novoVeiculo.veiculo_id,
        novoVeiculo.apelido,
        novoVeiculo.modelo,
        novoVeiculo.ano,
        novoVeiculo.km_atual,
        novoVeiculo.ultima_atualizacao
      ]);

      return jsonResponse({ ok: true, veiculo: novoVeiculo });
    }

    // 2. Atualizar hodômetro do veículo
    if (payload.action === "update_km") {
      const lastRowV = sheetVeiculo.getLastRow();
      if (lastRowV < 2) {
        return jsonResponse({ ok: false, error: "Nenhum veículo encontrado." });
      }

      const idsV = sheetVeiculo.getRange(2, 1, lastRowV - 1, 1).getValues();
      const rowIndex = idsV.findIndex(r => String(r[0]) === String(payload.veiculo_id));

      if (rowIndex === -1) {
        return jsonResponse({ ok: false, error: "Veículo não encontrado." });
      }

      const sheetRow = rowIndex + 2;
      const novoKm = Number(payload.km_atual);
      sheetVeiculo.getRange(sheetRow, 5, 1, 2).setValues([[novoKm, hoje]]);

      return jsonResponse({ ok: true, km_atual: novoKm, ultima_atualizacao: hoje });
    }

    // 3. CREATE na aba Manutencoes
    if (payload.action === "create") {
      const novoId = String(Date.now());
      const registro = {
        veiculo_id: String(payload.veiculo_id),
        id: novoId,
        componente: String(payload.componente).trim(),
        km_na_ultima_troca: Number(payload.km_na_ultima_troca || 0),
        data_ultima_troca: String(payload.data_ultima_troca || ""),
        vida_util_km: Number(payload.vida_util_km || 0),
        vida_util_meses: Number(payload.vida_util_meses || 0)
      };

      sheetManut.appendRow([
        registro.veiculo_id,
        registro.id,
        registro.componente,
        registro.km_na_ultima_troca,
        registro.data_ultima_troca,
        registro.vida_util_km,
        registro.vida_util_meses
      ]);

      return jsonResponse({ ok: true, registro: registro });
    }

    // 4. UPDATE e DELETE na aba Manutencoes
    if (payload.action === "update" || payload.action === "delete") {
      const lastRowM = sheetManut.getLastRow();
      if (lastRowM < 2) {
        return jsonResponse({ ok: false, error: "Nenhuma manutenção encontrada." });
      }

      const chaves = sheetManut.getRange(2, 1, lastRowM - 1, 2).getValues();
      const rowIndex = chaves.findIndex(
        r => String(r[0]) === String(payload.veiculo_id) && String(r[1]) === String(payload.id)
      );

      if (rowIndex === -1) {
        return jsonResponse({ ok: false, error: "Registro não encontrado para este veículo." });
      }

      const sheetRow = rowIndex + 2;

      if (payload.action === "delete") {
        sheetManut.deleteRow(sheetRow);
        return jsonResponse({ ok: true, deletedId: String(payload.id) });
      }

      if (payload.action === "update") {
        sheetManut.getRange(sheetRow, 3, 1, 5).setValues([[
          String(payload.componente).trim(),
          Number(payload.km_na_ultima_troca || 0),
          String(payload.data_ultima_troca || ""),
          Number(payload.vida_util_km || 0),
          Number(payload.vida_util_meses || 0)
        ]]);
        return jsonResponse({ ok: true, updatedId: String(payload.id) });
      }
    }

    return jsonResponse({ ok: false, error: "Ação inválida." });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}