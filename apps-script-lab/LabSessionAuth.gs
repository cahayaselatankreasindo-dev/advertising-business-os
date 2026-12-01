/**
 * CSK LAB session authentication.
 * PIN hashes and email allowlists must already exist in this LAB project's
 * Script Properties. This module never creates, resets, or rotates PINs.
 * Sessions live in Script Cache for 30 minutes and are bound to the active PIN hash.
 */
var CSK_LAB_SESSION_TTL_SECONDS_ = 1800;
var CSK_LAB_LOGIN_LOCK_SECONDS_ = 900;
var CSK_LAB_LOGIN_MAX_FAILURES_ = 5;
var CSK_LAB_PIN_HASH_ROUNDS_ = 3000;
var CSK_LAB_PIN_SETUP_SCRIPT_ID_ = "1IushkEIqi-CsKxsdx83sxs08_G5wk8rbOQ9A_eM0UF1wOKszDfYJqzB4";

function cskLabHex_(bytes) {
  return bytes.map(function (b) {
    var value = (b + 256) % 256;
    return ("0" + value.toString(16)).slice(-2);
  }).join("");
}

function cskLabHashPin_(pin, salt) {
  var value = String(salt) + "|" + String(pin);
  for (var i = 0; i < CSK_LAB_PIN_HASH_ROUNDS_; i++) {
    value = cskLabHex_(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8
    ));
  }
  return value;
}


/**
 * Legacy editor entry point. PIN setup now uses the private mobile Web App form.
 * Apps Script editor executions do not provide a spreadsheet UI context.
 */
function cskLabConfigurePinCredentials() {
  throw new Error("PIN_SETUP_USE_PRIVATE_WEB_APP: open the LAB Web App with ?view=pin-setup.");
}

/**
 * First-time PIN setup submitted by the private Web App.
 * The deployment must remain MYSELF / USER_DEPLOYING. The effective Google
 * account is authoritative for the Owner email; browser-supplied identity
 * cannot choose another Owner.
 */
function cskLabConfigurePinCredentialsFromWeb(input) {
  // Hard-lock credential setup to the isolated LAB Apps Script project.
  // This does not touch spreadsheet data or depend on API-token/guard helpers.
  var activeScriptId = String(ScriptApp.getScriptId() || "");
  if (activeScriptId !== CSK_LAB_PIN_SETUP_SCRIPT_ID_) {
    throw new Error("PIN_SETUP_WRONG_LAB_PROJECT");
  }

  input = input && typeof input === "object" ? input : {};
  var effectiveEmail = String(Session.getEffectiveUser().getEmail() || "").trim().toLowerCase();
  if (!effectiveEmail) throw new Error("OWNER_IDENTITY_UNAVAILABLE");
  var ownerEmail = String(input.ownerEmail || "").trim().toLowerCase();
  if (ownerEmail !== effectiveEmail) throw new Error("OWNER_EMAIL_MISMATCH");

  var teamEmails = String(input.teamEmails || "").split(/[;,\n]/)
    .map(function(email) { return email.trim().toLowerCase(); })
    .filter(Boolean);
  var ownerPin = String(input.ownerPin || "");
  var teamPin = String(input.teamPin || "");
  var emailPattern = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  if (!emailPattern.test(ownerEmail) || !teamEmails.length ||
      teamEmails.some(function(email) { return !emailPattern.test(email); })) {
    throw new Error("INVALID_OWNER_OR_TEAM_EMAIL");
  }
  if (teamEmails.indexOf(ownerEmail) >= 0 ||
      teamEmails.some(function(email, index) { return teamEmails.indexOf(email) !== index; })) {
    throw new Error("OWNER_AND_TEAM_EMAILS_MUST_BE_DISTINCT");
  }
  if (!/^(?:[0-9]{4}|[0-9]{8,12})$/.test(ownerPin) ||
      !/^(?:[0-9]{4}|[0-9]{8,12})$/.test(teamPin) ||
      ownerPin === teamPin) {
    throw new Error("INVALID_OR_DUPLICATE_PIN");
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var props = PropertiesService.getScriptProperties();
    var credentialKeys = [
      "CSK_OWNER_PIN_SALT", "CSK_OWNER_PIN_HASH",
      "CSK_TEAM_PIN_SALT", "CSK_TEAM_PIN_HASH"
    ];
    var configuredKeys = credentialKeys.filter(function(key) {
      return !!props.getProperty(key);
    });
    if (configuredKeys.length) {
      throw new Error("PIN_CREDENTIALS_ALREADY_OR_PARTIALLY_CONFIGURED; no values were changed.");
    }

    var savedOwnerEmail = String(props.getProperty("CSK_OWNER_EMAIL") || "").trim().toLowerCase();
    if (savedOwnerEmail && savedOwnerEmail !== ownerEmail) {
      throw new Error("OWNER_EMAIL_ALREADY_CONFIGURED_MISMATCH");
    }
    var savedTeamEmails = String(props.getProperty("CSK_TEAM_EMAILS") || "")
      .split(/[;,\\n]/).map(function(email) { return email.trim().toLowerCase(); }).filter(Boolean);
    if (savedTeamEmails.length &&
        savedTeamEmails.slice().sort().join(",") !== teamEmails.slice().sort().join(",")) {
      throw new Error("TEAM_EMAILS_ALREADY_CONFIGURED_MISMATCH");
    }

    var ownerSalt = Utilities.getUuid() + Utilities.getUuid();
    var teamSalt = Utilities.getUuid() + Utilities.getUuid();
    props.setProperties({
      CSK_OWNER_EMAIL: ownerEmail,
      CSK_TEAM_EMAILS: teamEmails.join(","),
      CSK_OWNER_PIN_SALT: ownerSalt,
      CSK_OWNER_PIN_HASH: cskLabHashPin_(ownerPin, ownerSalt),
      CSK_TEAM_PIN_SALT: teamSalt,
      CSK_TEAM_PIN_HASH: cskLabHashPin_(teamPin, teamSalt)
    }, false);

    ownerPin = "";
    teamPin = "";
    input.ownerPin = "";
    input.teamPin = "";
    return {
      status: "success",
      ownerEmailConfigured: true,
      teamEmailsConfigured: teamEmails.length,
      ownerPinHashConfigured: true,
      teamPinHashConfigured: true
    };
  } finally {
    lock.releaseLock();
  }
}

function cskLabConstantTimeEquals_(left, right) {
  left = String(left || "");
  right = String(right || "");
  var diff = left.length ^ right.length;
  var max = Math.max(left.length, right.length);
  for (var i = 0; i < max; i++) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function cskLabLoginStateKey_(email) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(email || "").trim().toLowerCase(),
    Utilities.Charset.UTF_8
  );
  return "CSK_LAB_LOGIN_" + cskLabHex_(digest).slice(0, 32);
}

function cskLabReadLoginState_(props, key) {
  var raw = props.getProperty(key);
  if (!raw) return {};
  try {
    var state = JSON.parse(raw);
    return state && typeof state === "object" ? state : {};
  } catch (err) {
    return {};
  }
}

function cskLabCheckLoginLock_(email) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var key = cskLabLoginStateKey_(email);
    var state = cskLabReadLoginState_(props, key);
    var now = Date.now();
    if (Number(state.lockedUntil || 0) > now) throw new Error("LOGIN_LOCKED_15_MIN");
    if (!state.lastFailureAt || now - Number(state.lastFailureAt) >= CSK_LAB_LOGIN_LOCK_SECONDS_ * 1000) {
      props.deleteProperty(key);
    }
  } finally {
    lock.releaseLock();
  }
}

function cskLabRecordLoginFailure_(email) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var key = cskLabLoginStateKey_(email);
    var state = cskLabReadLoginState_(props, key);
    var now = Date.now();
    var failures = Number(state.failures || 0);
    if (!state.lastFailureAt || now - Number(state.lastFailureAt) >= CSK_LAB_LOGIN_LOCK_SECONDS_ * 1000) {
      failures = 0;
    }
    failures += 1;
    var locked = failures >= CSK_LAB_LOGIN_MAX_FAILURES_;
    props.setProperty(key, JSON.stringify({
      failures: failures,
      lastFailureAt: now,
      lockedUntil: locked ? now + CSK_LAB_LOGIN_LOCK_SECONDS_ * 1000 : 0
    }));
    return locked;
  } finally {
    lock.releaseLock();
  }
}

function cskLabClearLoginFailures_(email) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    PropertiesService.getScriptProperties().deleteProperty(cskLabLoginStateKey_(email));
  } finally {
    lock.releaseLock();
  }
}

function cskLabSessionKey_(sessionId) {
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(String(sessionId || ""))) {
    throw new Error("AUTH_REQUIRED");
  }
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(sessionId), Utilities.Charset.UTF_8
  );
  return "CSK_LAB_SESSION_" + cskLabHex_(digest);
}

function cskLabLogin_(email, pin, sessionId) {
  cskLabRequireDummySheet_();
  email = String(email || "").trim().toLowerCase();
  pin = String(pin || "");
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email) ||
      !/^(?:[0-9]{4}|[0-9]{8,12})$/.test(pin)) throw new Error("LOGIN_INVALID");
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(String(sessionId || ""))) throw new Error("LOGIN_INVALID");

  var props = PropertiesService.getScriptProperties();
  var ownerEmail = String(props.getProperty("CSK_OWNER_EMAIL") || "").trim().toLowerCase();
  var teamEmails = String(props.getProperty("CSK_TEAM_EMAILS") || "")
    .split(/[;,\n]/).map(function (value) { return value.trim().toLowerCase(); }).filter(Boolean);
  var role = email && email === ownerEmail ? "owner" : (teamEmails.indexOf(email) >= 0 ? "team" : "");
  var prefix = role === "owner" ? "CSK_OWNER" : "CSK_TEAM";
  var salt = role ? String(props.getProperty(prefix + "_PIN_SALT") || "") : "";
  var expected = role ? String(props.getProperty(prefix + "_PIN_HASH") || "") : "";

  if (!role) {
    // Keep unknown-account timing closer to a real PIN verification without
    // revealing whether an email is present in the Owner/Team allowlist.
    cskLabHashPin_(pin, "unknown-account-salt");
    throw new Error("LOGIN_INVALID");
  }
  if (!salt || !expected) throw new Error("PIN_NOT_CONFIGURED");
  cskLabCheckLoginLock_(email);
  var actual = cskLabHashPin_(pin, salt);
  if (!cskLabConstantTimeEquals_(actual, expected)) {
    if (cskLabRecordLoginFailure_(email)) throw new Error("LOGIN_LOCKED_15_MIN");
    throw new Error("LOGIN_INVALID");
  }

  cskLabClearLoginFailures_(email);
  var session = {
    email: email,
    role: role,
    credentialHash: expected,
    issuedAt: new Date().toISOString()
  };
  CacheService.getScriptCache().put(
    cskLabSessionKey_(sessionId), JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_
  );
  return {
    status: "success",
    identity: { email: email, role: role },
    expiresIn: CSK_LAB_SESSION_TTL_SECONDS_
  };
}

function cskLabRequireSession_(sessionId) {
  var cache = CacheService.getScriptCache();
  var key = cskLabSessionKey_(sessionId);
  var raw = cache.get(key);
  if (!raw) throw new Error("SESSION_EXPIRED");
  var session;
  try {
    session = JSON.parse(raw);
  } catch (err) {
    cache.remove(key);
    throw new Error("SESSION_INVALID");
  }

  var props = PropertiesService.getScriptProperties();
  var ownerEmail = String(props.getProperty("CSK_OWNER_EMAIL") || "").trim().toLowerCase();
  var teamEmails = String(props.getProperty("CSK_TEAM_EMAILS") || "")
    .split(/[;,\n]/).map(function (value) { return value.trim().toLowerCase(); }).filter(Boolean);
  var prefix = session.email === ownerEmail ? "CSK_OWNER" :
    (teamEmails.indexOf(session.email) >= 0 ? "CSK_TEAM" : "");
  if (!prefix) {
    cache.remove(key);
    throw new Error("AUTH_EMAIL_NOT_ALLOWED");
  }
  var currentHash = String(props.getProperty(prefix + "_PIN_HASH") || "");
  if (!currentHash || !cskLabConstantTimeEquals_(currentHash, session.credentialHash)) {
    cache.remove(key);
    throw new Error("SESSION_REVOKED");
  }
  var identity = { email: session.email, role: prefix === "CSK_OWNER" ? "owner" : "team" };
  cache.put(key, JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_);
  return identity;
}

function cskLabLogout_(sessionId) {
  CacheService.getScriptCache().remove(cskLabSessionKey_(sessionId));
  return { status: "success", message: "Sesi ditutup." };
}
