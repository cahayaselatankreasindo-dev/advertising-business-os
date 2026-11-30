/**
 * CSK BUSINESS OS — LAB ONLY integration smoke test.
 * Paste this file only into the container-bound Apps Script project for
 * "TEST ONLY - CSK BUSINESS OS - DATA DUMMY - JANGAN PAKAI PRODUKSI".
 *
 * This file MUST NOT be deployed or copied into the production script.
 * No web app is created. No email is sent. No production data is accessed.
 */
var CSK_LAB_SHEET_ID = "19le34ltpZCMIHmjw2n_JbEvrtZBWNTKd61U-xEAoR5Y";
var CSK_LAB_TABLES = [
  "Leads", "Clients", "Projects", "Finance", "Memory", "Marketing_Spend",
  "Costings", "Project_Costs"
];

function cskLabRequireDummySheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss || ss.getId() !== CSK_LAB_SHEET_ID) {
    throw new Error("DIBATALKAN: Bukan spreadsheet LAB CSK yang benar.");
  }
  var title = ss.getName();
  if (title.indexOf("TEST ONLY - CSK BUSINESS OS") !== 0) {
    throw new Error("DIBATALKAN: nama database uji tidak cocok.");
  }
  CSK_LAB_TABLES.forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) throw new Error("DIBATALKAN: tab LAB tidak ada: " + name);
    var lastRow = sheet.getLastRow();
    if (lastRow === 0) throw new Error("DIBATALKAN: tab tanpa header: " + name);
    if (lastRow > 1) {
      var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      ids.forEach(function (r) {
        var id = String(r[0] == null ? "" : r[0]).trim();
        if (id && id.indexOf("TEST-") !== 0 &&
            id.indexOf("QA-LAB-") !== 0) {
          throw new Error("DIBATALKAN: ID bukan dummy pada " + name + ".");
        }
      });
    }
  });
  // Sync_all calls autoTriggerPillars; refuse to run if ANY won leads exist.
  var leads = typeof readSheetData_ === "function"
    ? readSheetData_(ss, "Leads") : [];
  if (leads.some(function (l) {
    var status = String(l.status || "").toLowerCase().replace(/[\s_-]/g, "");
    return status === "won" || status === "dealmenang" || status === "dealwin";
  })) {
    throw new Error("DIBATALKAN: ada Lead WON di LAB. Tidak aman untuk tes.");
  }
  return ss;
}

/** Read-only preflight; never prints or changes an API token. */
/**
 * Public, read-only entry point for the LAB readiness check.
 * Safe to select from the Apps Script editor function dropdown.
 * Returns status flags only; never returns PINs, hashes, or API tokens.
 */
function cskLabReadinessCheck() {
  return cskLabCheckReadiness_();
}

function cskLabCheckReadiness_() {
  var ss = cskLabRequireDummySheet_();
  if (typeof doGet !== "function" || typeof doPost !== "function" ||
      typeof getApiToken_ !== "function" ||
      typeof isAuthorized_ !== "function" ||
      typeof findRowById_ !== "function") {
    throw new Error("Handler backend wajib tidak ditemukan di Code.gs.");
  }
  var tokens = getApiTokens_();
  var ownerSecure = !!tokens.owner && tokens.owner.length >= 20 &&
    tokens.owner !== "GANTI-DENGAN-TOKEN-RAHASIA-ANDA";
  var teamSecure = !!tokens.team && tokens.team.length >= 20 &&
    tokens.team !== "GANTI-DENGAN-TOKEN-RAHASIA-ANDA";
  var props = PropertiesService.getScriptProperties();
  var pinCredentialsConfigured = !!(
    props.getProperty("CSK_OWNER_EMAIL") &&
    props.getProperty("CSK_OWNER_PIN_SALT") &&
    props.getProperty("CSK_OWNER_PIN_HASH") &&
    props.getProperty("CSK_TEAM_EMAILS") &&
    props.getProperty("CSK_TEAM_PIN_SALT") &&
    props.getProperty("CSK_TEAM_PIN_HASH")
  );
  var status = {
    labIdVerified: ss.getId() === CSK_LAB_SHEET_ID,
    backendPresent: true,
    apiTokenConfigured: ownerSecure,
    ownerApiTokenConfigured: ownerSecure,
    teamApiTokenConfigured: teamSecure,
    sessionAuthModulePresent: typeof cskLabLogin_ === "function" &&
      typeof cskLabRequireSession_ === "function" && typeof cskLabLogout_ === "function",
    pinCredentialsConfigured: pinCredentialsConfigured,
    externalWebAppRequired: false
  };
  Logger.log(JSON.stringify(status));
  return status;
}

/** Strong random LAB token, generated and stored ONLY in LAB Script Properties. */
function cskLabEnsurePrivateToken_() {
  cskLabRequireDummySheet_();
  var props = PropertiesService.getScriptProperties();
  var owner = String(props.getProperty("OWNER_API_TOKEN") || "").trim();
  var legacyOwner = String(props.getProperty("API_TOKEN") || "").trim();
  var team = String(props.getProperty("TEAM_API_TOKEN") || "").trim();
  var createdOwner = false;
  var createdTeam = false;

  // Preserve a valid existing Owner secret during migration; never rotate it
  // merely because the Team secret is absent.
  if ((!owner || owner.length < 20) && legacyOwner.length >= 20) {
    owner = legacyOwner;
    props.setProperty("OWNER_API_TOKEN", owner);
    props.deleteProperty("API_TOKEN");
  }
  if (!owner || owner.length < 20) {
    owner = generateApiToken_();
    props.setProperty("OWNER_API_TOKEN", owner);
    createdOwner = true;
  }
  if (!team || team.length < 20) {
    team = generateApiToken_();
    props.setProperty("TEAM_API_TOKEN", team);
    createdTeam = true;
  }
  if (owner.length < 20 || team.length < 20 || owner === team) {
    throw new Error("DIBATALKAN: token Owner/Tim LAB belum berhasil disiapkan.");
  }
  return {
    created: createdOwner || createdTeam,
    createdOwner: createdOwner,
    createdTeam: createdTeam,
    configured: true,
    rolesConfigured: 2
  };
}

function cskLabParseOutput_(output) {
  if (!output || typeof output.getContent !== "function") {
    throw new Error("Apps Script tidak mengembalikan respons TextOutput.");
  }
  var value = JSON.parse(output.getContent());
  if (value.status !== "success") {
    throw new Error("API LAB menolak request: " + (value.message || "unknown"));
  }
  return value;
}

/** Authenticated read through POST; bearer token is never sent in a URL. */
function cskLabReadPost_(token) {
  return doPost({
    postData: {
      contents: JSON.stringify({
        action: "read",
        token: token || "",
        protocolVersion: 2
      })
    }
  });
}

/**
 * Runs real POST read/write handlers against TEST-ONLY spreadsheet, then cleans up.
 * - Ensure LAB-bound spreadsheet + all IDs dummy.
 * - Requires Owner and Team API tokens to be provisioned beforehand; does not mutate Script Properties.
 * - Reject unauthenticated requests.
 * - Insert, read back, update, read back, delete, read back.
 * - Finally cleanup a single QA-LAB- temporary ID even after an exception.
 * No deployment and no real client data.
 */
function cskLabRunIsolatedSmokeTest_() {
  var ss = cskLabRequireDummySheet_();
  cskLabCheckReadiness_();
  var tokens = getApiTokens_();
  if (!tokens.owner || !tokens.team) {
    throw new Error("LAB API token properties must be explicitly provisioned before running the smoke test.");
  }
  var token = tokens.owner;
  var teamToken = tokens.team;
  if (!token || !teamToken || token === teamToken ||
      !isAuthorized_({token:token}) || !isAuthorized_({token:teamToken}) ||
      isAuthorized_({token:""}) || isAuthorized_({token:"INVALID-TEST-TOKEN"})) {
    throw new Error("DIBATALKAN: autentikasi API LAB Owner/Tim belum aman.");
  }

  // GET never returns data; all authenticated reads must use POST.
  var getDisabled = JSON.parse(doGet().getContent());
  if (getDisabled.code !== "POST_REQUIRED" || getDisabled.data !== undefined) {
    throw new Error("DIBATALKAN: GET tidak menolak pembacaan data.");
  }
  // A POST read without a valid token must be denied.
  var denied = JSON.parse(cskLabReadPost_("").getContent());
  if (denied.status !== "error") {
    throw new Error("DIBATALKAN: POST read tanpa token masih dapat membaca data.");
  }

  // Team read must never include private business modules.
  var teamRead = JSON.parse(cskLabReadPost_(teamToken).getContent());
  var privateAreas = ["finance","memory","marketingSpend","costings","projectCosts"];
  if (teamRead.status !== "success" || !teamRead.data || teamRead.data.role !== "team") {
    throw new Error("DIBATALKAN: role Team tidak diverifikasi oleh backend.");
  }
  privateAreas.forEach(function(area) {
    if (!Array.isArray(teamRead.data[area]) || teamRead.data[area].length !== 0) {
      throw new Error("DIBATALKAN: Team menerima data privat " + area + ".");
    }
  });
  if (getRequestRole_({token:teamToken,role:"owner"}) !== "team") {
    throw new Error("DIBATALKAN: payload role browser dapat menaikkan hak akses.");
  }

  var id = "QA-LAB-" + new Date().getTime() + "-" +
    Utilities.getUuid().slice(0, 8);
  var first = {
    id: id, date: Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd"),
    name: "QA LAB GENERATED - BUAT", phone: "000000000",
    source: "QA LAB", value: 100, status: "new",
    notes: "SIMULASI - AUTO DELETE AFTER TEST",
    email: "", website: "", industry: "", pic: "",
    picTitle: "", linkedin: "", score: 0
  };
  var done = {inserted:false, updated:false, deleted:false, verified:false};
  var firstVersions = {}; firstVersions[id] = null;
  try {
    cskLabParseOutput_(doPost({
      postData: { contents: JSON.stringify({
        action: "sync_all", token: token, protocolVersion: 2,
        expectedRecords: {Leads: firstVersions}, leads: [first]
      }) }
    }));
    var afterInsert = cskLabParseOutput_(cskLabReadPost_(token)).data.leads.filter(function (r) { return String(r.id) === id; });
    if (afterInsert.length !== 1 || afterInsert[0].name !== first.name) {
      throw new Error("Readback gagal setelah INSERT.");
    }
    done.inserted = true;

    var updated = {};
    Object.keys(first).forEach(function (key) { updated[key] = first[key]; });
    updated.name = "QA LAB GENERATED - DIPERBARUI";
    updated.notes = "QA LAB UPDATE TEST";
    var updateVersions = {}; updateVersions[id] = stableRecordFingerprint_(afterInsert[0]);
    cskLabParseOutput_(doPost({
      postData: { contents: JSON.stringify({
        action: "sync_all", token: token, protocolVersion: 2,
        expectedRecords: {Leads: updateVersions}, leads: [updated]
      }) }
    }));
    var afterUpdate = cskLabParseOutput_(cskLabReadPost_(token)).data.leads.filter(function (r) { return String(r.id) === id; });
    if (afterUpdate.length !== 1 ||
        afterUpdate[0].name !== updated.name) {
      throw new Error("Readback gagal setelah UPDATE.");
    }
    done.updated = true;

    cskLabParseOutput_(doPost({
      postData: { contents: JSON.stringify({
        action: "delete", token: token, protocolVersion: 2, sheet: "Leads", id: id,
        expectedFingerprint: stableRecordFingerprint_(afterUpdate[0])
      }) }
    }));
    var afterDelete = cskLabParseOutput_(cskLabReadPost_(token)).data.leads.filter(function (r) { return String(r.id) === id; });
    if (afterDelete.length) {
      throw new Error("Readback gagal setelah DELETE.");
    }
    done.deleted = true;
    done.verified = true;
    Logger.log(JSON.stringify({
      status:"LAB_TEST_PASS", labSheet:CSK_LAB_SHEET_ID,
      authenticationRequired:true, ownerAndTeamTokensConfigured:true,
      teamPrivateReadFiltered:true,
      test:done
    }));
    return done;
  } finally {
    // Cleanup ONLY the newly-generated dummy ID in THIS verified LAB sheet.
    // Never delete any TEST- leads already present before the test.
    var labSheet = ss.getSheetByName("Leads");
    var rowToRemove = findRowById_(labSheet, id);
    if (rowToRemove > 1) labSheet.deleteRow(rowToRemove);
  }
}


/**
 * Non-mutating Owner/Team isolation test against the actual guarded LAB handlers.
 * It checks Team read filtering and rejects Team writes/deletes to private sheets.
 */
function cskLabRunRoleIsolationTests_() {
  var ss = cskLabRequireDummySheet_();
  var tokens = getApiTokens_();
  if (!tokens.owner || !tokens.team || tokens.owner === tokens.team) {
    throw new Error("LAB_ROLE_TEST_FAIL: separate Owner/Team tokens are required.");
  }

  var privateCases = [
    {sheet:"Finance", key:"finance"},
    {sheet:"Memory", key:"memory"},
    {sheet:"Marketing_Spend", key:"marketingSpend"},
    {sheet:"Costings", key:"costings"},
    {sheet:"Project_Costs", key:"projectCosts"}
  ];
  var publicAreas = ["leads", "clients", "projects"];
  var beforeRows = {};
  privateCases.forEach(function(testCase) {
    var sheet = ss.getSheetByName(testCase.sheet);
    if (!sheet) throw new Error("LAB_ROLE_TEST_FAIL: missing sheet " + testCase.sheet);
    beforeRows[testCase.sheet] = sheet.getLastRow();
  });

  var ownerRead = JSON.parse(cskLabReadPost_(tokens.owner).getContent());
  if (ownerRead.status !== "success" || !ownerRead.data || ownerRead.data.role !== "owner") {
    throw new Error("LAB_ROLE_TEST_FAIL: Owner read was not authorized.");
  }
  publicAreas.concat(privateCases.map(function(testCase) { return testCase.key; }))
    .forEach(function(area) {
      if (!Array.isArray(ownerRead.data[area])) {
        throw new Error("LAB_ROLE_TEST_FAIL: Owner response missing array " + area + ".");
      }
    });

  var teamRead = JSON.parse(cskLabReadPost_(tokens.team).getContent());
  if (teamRead.status !== "success" || !teamRead.data || teamRead.data.role !== "team") {
    throw new Error("LAB_ROLE_TEST_FAIL: Team read was not authorized.");
  }
  publicAreas.forEach(function(area) {
    if (!Array.isArray(teamRead.data[area])) {
      throw new Error("LAB_ROLE_TEST_FAIL: Team response missing permitted area " + area + ".");
    }
  });
  privateCases.forEach(function(testCase) {
    if (!Array.isArray(teamRead.data[testCase.key]) || teamRead.data[testCase.key].length !== 0) {
      throw new Error("LAB_ROLE_TEST_FAIL: Team read exposed " + testCase.sheet + ".");
    }
  });
  if (getRequestRole_({token:tokens.team,role:"owner"}) !== "team") {
    throw new Error("LAB_ROLE_TEST_FAIL: browser-supplied role elevated Team privileges.");
  }

  // Every Team write test supplies a valid synthetic ID and expected version.
  // This ensures the request guard passes and the live doPost role check is tested.
  privateCases.forEach(function(testCase) {
    var id = "QA-LAB-ROLE-DENY-" + testCase.key.toUpperCase().replace(/[^A-Z0-9]/g, "");
    var versions = {};
    versions[testCase.sheet] = {};
    versions[testCase.sheet][id] = null;
    var payload = {
      action:"sync_all",
      token:tokens.team,
      protocolVersion:2,
      expectedRecords:versions
    };
    var row = {id:id, description:"MUST NOT WRITE - synthetic role test"};
    payload[testCase.key] = [row];
    var response = JSON.parse(doPost({postData:{contents:JSON.stringify(payload)}}).getContent());
    var expectedMessage = "Role team tidak boleh menyinkronkan " + testCase.sheet + ".";
    if (response.status === "success" ||
        String(response.message || "").indexOf(expectedMessage) === -1) {
      throw new Error("LAB_ROLE_TEST_FAIL: Team sync restriction was not reached for " + testCase.sheet + ".");
    }
  });

  // Team deletion is denied by the live handler before any row lookup or mutation.
  privateCases.forEach(function(testCase) {
    var id = "QA-LAB-ROLE-DENY-DELETE-" + testCase.key.toUpperCase().replace(/[^A-Z0-9]/g, "");
    var response = JSON.parse(doPost({postData:{contents:JSON.stringify({
      action:"delete",
      token:tokens.team,
      protocolVersion:2,
      sheet:testCase.sheet,
      id:id,
      expectedFingerprint:"LAB-NEGATIVE-TEST-FINGERPRINT"
    })}}).getContent());
    if (response.status !== "error" || response.code !== "FORBIDDEN") {
      throw new Error("LAB_ROLE_TEST_FAIL: Team delete restriction was not enforced for " + testCase.sheet + ".");
    }
  });

  privateCases.forEach(function(testCase) {
    if (ss.getSheetByName(testCase.sheet).getLastRow() !== beforeRows[testCase.sheet]) {
      throw new Error("LAB_ROLE_TEST_FAIL: private sheet row count changed: " + testCase.sheet);
    }
  });

  var result = {
    status:"LAB_ROLE_ISOLATION_PASS",
    labIdVerified:ss.getId() === CSK_LAB_SHEET_ID,
    ownerReadAllowed:true,
    teamReadAllowed:true,
    teamPrivateAreasFiltered:privateCases.length,
    teamPrivateSyncRejected:privateCases.length,
    teamPrivateDeleteRejected:privateCases.length,
    forgedTeamRoleRejected:true,
    privateSheetRowsUnchanged:true
  };
  Logger.log(JSON.stringify(result));
  return result;
}

/**
 * One-click LAB acceptance runner for the Apps Script editor.
 * Requires provisioned Owner/Team tokens and existing PIN properties.
 * The final smoke test creates, updates, reads, and deletes one synthetic QA
 * Lead in the exact TEST ONLY spreadsheet; cleanup runs in a finally block.
 * This function is private to Apps Script and is not callable from the browser.
 */
function cskLabRunAllAcceptanceTests_() {
  var readiness = cskLabCheckReadiness_();
  var required = [
    "labIdVerified",
    "backendPresent",
    "ownerApiTokenConfigured",
    "teamApiTokenConfigured",
    "sessionAuthModulePresent",
    "pinCredentialsConfigured"
  ];
  required.forEach(function(key) {
    if (readiness[key] !== true) {
      throw new Error("LAB_ACCEPTANCE_BLOCKED: readiness check failed for " + key + ".");
    }
  });

  var results = {};
  results.guard = cskLabRunGuardNegativeTests_();
  results.handlers = cskLabVerifyActiveHandlers_();
  results.roles = cskLabRunRoleIsolationTests_();
  results.crud = cskLabRunIsolatedSmokeTest_();

  if (!results.crud || results.crud.verified !== true || results.crud.deleted !== true) {
    throw new Error("LAB_ACCEPTANCE_FAILED: temporary synthetic Lead CRUD did not fully complete.");
  }

  var summary = {
    status: "LAB_FULL_ACCEPTANCE_PASS",
    labIdVerified: readiness.labIdVerified,
    ownerAndTeamCredentialsReady: true,
    requestGuard: results.guard.status,
    liveHandlerGuard: results.handlers.status,
    ownerTeamIsolation: results.roles.status,
    syntheticLeadCrud: "PASS",
    syntheticLeadCleanup: "PASS",
    productionTouched: false
  };
  Logger.log(JSON.stringify(summary));
  return summary;
}

