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
      .split(/[;,\n]/).map(function(email) { return email.trim().toLowerCase(); }).filter(Boolean);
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

function cskLabResumeKey_(resumeTicket) {
  if (!/^[a-f0-9]{64}$/i.test(String(resumeTicket || ""))) {
    throw new Error("RESUME_INVALID");
  }
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(resumeTicket), Utilities.Charset.UTF_8
  );
  return "CSK_LAB_RESUME_" + cskLabHex_(digest);
}

function cskLabIdentityForEmail_(props, email) {
  email = String(email || "").trim().toLowerCase();
  var ownerEmail = String(props.getProperty("CSK_OWNER_EMAIL") || "").trim().toLowerCase();
  var teamEmails = String(props.getProperty("CSK_TEAM_EMAILS") || "")
    .split(/[;,\\n]/).map(function (value) { return value.trim().toLowerCase(); }).filter(Boolean);
  if (email && email === ownerEmail) return { email: email, role: "owner", prefix: "CSK_OWNER" };
  if (teamEmails.indexOf(email) >= 0) return { email: email, role: "team", prefix: "CSK_TEAM" };
  return null;
}

function cskLabReadResumeRecord_(props, key) {
  var raw = props.getProperty(key);
  if (!raw) return null;
  try {
    var record = JSON.parse(raw);
    return record && typeof record === "object" && !Array.isArray(record) ? record : null;
  } catch (err) {
    return null;
  }
}

/** Remove expired records and cap the durable ticket registry. Raw tickets are never stored. */
function cskLabPruneResumeTickets_(props, now) {
  var all = props.getProperties();
  var records = [];
  Object.keys(all).forEach(function (key) {
    if (key.indexOf("CSK_LAB_RESUME_") !== 0) return;
    var record = cskLabReadResumeRecord_(props, key);
    var expiresAt = Number(record && record.expiresAt || 0);
    var absoluteExpiresAt = Number(record && record.absoluteExpiresAt || 0);
    if (!record || expiresAt <= now || absoluteExpiresAt <= now) {
      props.deleteProperty(key);
      return;
    }
    records.push({ key: key, lastActivityAt: Number(record.lastActivityAt || record.createdAt || 0) });
  });
  records.sort(function (a, b) { return a.lastActivityAt - b.lastActivityAt; });
  while (records.length > CSK_LAB_RESUME_MAX_RECORDS_) {
    props.deleteProperty(records.shift().key);
  }
}

function cskLabSaveResumeRecord_(props, key, record, now) {
  cskLabPruneResumeTickets_(props, now);
  props.setProperty(key, JSON.stringify(record));
  cskLabPruneResumeTickets_(props, now);
}

function cskLabLogin_(email, pin, sessionId, resumeTicket) {
  cskLabRequireDummySheet_();
  email = String(email || "").trim().toLowerCase();
  pin = String(pin || "");
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$/.test(email) ||
      !/^(?:[0-9]{4}|[0-9]{8,12})$/.test(pin)) throw new Error("LOGIN_INVALID");
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(String(sessionId || ""))) throw new Error("LOGIN_INVALID");

  var props = PropertiesService.getScriptProperties();
  var identity = cskLabIdentityForEmail_(props, email);
  var role = identity ? identity.role : "";
  var prefix = identity ? identity.prefix : "";
  var salt = role ? String(props.getProperty(prefix + "_PIN_SALT") || "") : "";
  var expected = role ? String(props.getProperty(prefix + "_PIN_HASH") || "") : "";

  if (!role) {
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

  var now = Date.now();
  var resumeKey = "";
  if (resumeTicket) {
    resumeKey = cskLabResumeKey_(resumeTicket);
    if (props.getProperty(resumeKey)) throw new Error("RESUME_INVALID");
    var absoluteExpiresAt = now + CSK_LAB_RESUME_ABSOLUTE_SECONDS_ * 1000;
    cskLabSaveResumeRecord_(props, resumeKey, {
      email: email,
      role: role,
      credentialHash: expected,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: Math.min(now + CSK_LAB_SESSION_TTL_SECONDS_ * 1000, absoluteExpiresAt),
      absoluteExpiresAt: absoluteExpiresAt
    }, now);
  }

  cskLabClearLoginFailures_(email);
  var session = {
    email: email,
    role: role,
    credentialHash: expected,
    resumeKey: resumeKey,
    issuedAt: new Date().toISOString()
  };
  try {
    CacheService.getScriptCache().put(
      cskLabSessionKey_(sessionId), JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_
    );
  } catch (err) {
    if (resumeKey) props.deleteProperty(resumeKey);
    throw err;
  }
  return {
    status: "success",
    identity: { email: email, role: role },
    expiresIn: CSK_LAB_SESSION_TTL_SECONDS_,
    resumeExpiresIn: resumeKey ? CSK_LAB_RESUME_ABSOLUTE_SECONDS_ : 0
  };
}

/**
 * Rotate a one-time resume ticket and issue a fresh short-lived access session.
 * The old ticket is consumed under a script lock to prevent parallel replay.
 */
function cskLabResumeSession_(resumeTicket, sessionId, nextResumeTicket) {
  cskLabRequireDummySheet_();
  var oldKey = cskLabResumeKey_(resumeTicket);
  var nextKey = cskLabResumeKey_(nextResumeTicket);
  var sessionKey = cskLabSessionKey_(sessionId);
  if (oldKey === nextKey) throw new Error("RESUME_INVALID");

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var record = cskLabReadResumeRecord_(props, oldKey);
    if (!record) throw new Error("RESUME_INVALID");
    if (Number(record.expiresAt || 0) <= now ||
        Number(record.absoluteExpiresAt || 0) <= now) {
      props.deleteProperty(oldKey);
      throw new Error("SESSION_EXPIRED");
    }

    var identity = cskLabIdentityForEmail_(props, record.email);
    if (!identity || identity.role !== record.role) {
      props.deleteProperty(oldKey);
      throw new Error("AUTH_EMAIL_NOT_ALLOWED");
    }
    var currentHash = String(props.getProperty(identity.prefix + "_PIN_HASH") || "");
    if (!currentHash || !cskLabConstantTimeEquals_(currentHash, record.credentialHash)) {
      props.deleteProperty(oldKey);
      throw new Error("SESSION_REVOKED");
    }
    if (props.getProperty(nextKey)) throw new Error("RESUME_INVALID");

    var nextRecord = {
      email: identity.email,
      role: identity.role,
      credentialHash: currentHash,
      createdAt: Number(record.createdAt || now),
      lastActivityAt: now,
      expiresAt: Math.min(now + CSK_LAB_SESSION_TTL_SECONDS_ * 1000, Number(record.absoluteExpiresAt)),
      absoluteExpiresAt: Number(record.absoluteExpiresAt)
    };
    var session = {
      email: identity.email,
      role: identity.role,
      credentialHash: currentHash,
      resumeKey: nextKey,
      issuedAt: new Date(now).toISOString()
    };

    cskLabSaveResumeRecord_(props, nextKey, nextRecord, now);
    try {
      CacheService.getScriptCache().put(sessionKey, JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_);
    } catch (err) {
      props.deleteProperty(nextKey);
      throw err;
    }
    props.deleteProperty(oldKey);
    return {
      status: "success",
      identity: { email: identity.email, role: identity.role },
      expiresIn: CSK_LAB_SESSION_TTL_SECONDS_,
      resumeExpiresIn: Math.max(0, Math.floor((nextRecord.absoluteExpiresAt - now) / 1000))
    };
  } finally {
    lock.releaseLock();
  }
}

/** Slide the durable resume ticket only after a valid authenticated request. */
function cskLabTouchResumeTicket_(resumeKey, session) {
  if (!resumeKey) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var props = PropertiesService.getScriptProperties();
    var now = Date.now();
    var record = cskLabReadResumeRecord_(props, resumeKey);
    if (!record) throw new Error("SESSION_REVOKED");
    if (Number(record.expiresAt || 0) <= now ||
        Number(record.absoluteExpiresAt || 0) <= now) {
      props.deleteProperty(resumeKey);
      throw new Error("SESSION_EXPIRED");
    }
    var identity = cskLabIdentityForEmail_(props, session.email);
    if (!identity || identity.role !== session.role ||
        !cskLabConstantTimeEquals_(String(record.credentialHash || ""), String(session.credentialHash || ""))) {
      props.deleteProperty(resumeKey);
      throw new Error("SESSION_REVOKED");
    }
    var currentHash = String(props.getProperty(identity.prefix + "_PIN_HASH") || "");
    if (!currentHash || !cskLabConstantTimeEquals_(currentHash, session.credentialHash)) {
      props.deleteProperty(resumeKey);
      throw new Error("SESSION_REVOKED");
    }
    record.lastActivityAt = now;
    record.expiresAt = Math.min(now + CSK_LAB_SESSION_TTL_SECONDS_ * 1000, Number(record.absoluteExpiresAt));
    props.setProperty(resumeKey, JSON.stringify(record));
  } finally {
    lock.releaseLock();
  }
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
  var identity = cskLabIdentityForEmail_(props, session.email);
  if (!identity) {
    cache.remove(key);
    throw new Error("AUTH_EMAIL_NOT_ALLOWED");
  }
  var currentHash = String(props.getProperty(identity.prefix + "_PIN_HASH") || "");
  if (!currentHash || !cskLabConstantTimeEquals_(currentHash, session.credentialHash) ||
      (session.role && session.role !== identity.role)) {
    cache.remove(key);
    throw new Error("SESSION_REVOKED");
  }
  if (session.resumeKey) cskLabTouchResumeTicket_(session.resumeKey, session);
  cache.put(key, JSON.stringify(session), CSK_LAB_SESSION_TTL_SECONDS_);
  return { email: identity.email, role: identity.role };
}

/** Revoke the access session and its durable ticket, even if CacheService evicted the session. */
function cskLabLogout_(sessionId, resumeTicket) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var cache = CacheService.getScriptCache();
    var props = PropertiesService.getScriptProperties();
    var session = null;
    if (sessionId) {
      var sessionKey = cskLabSessionKey_(sessionId);
      var raw = cache.get(sessionKey);
      if (raw) {
        try { session = JSON.parse(raw); } catch (_) { session = null; }
      }
      cache.remove(sessionKey);
    }
    if (session && session.resumeKey) props.deleteProperty(String(session.resumeKey));
    if (resumeTicket) {
      props.deleteProperty(cskLabResumeKey_(resumeTicket));
    }
    return { status: "success", message: "Sesi ditutup." };
  } finally {
    lock.releaseLock();
  }
}

var CSK_LAB_RESUME_MAX_RECORDS_ = 200;
var CSK_LAB_RESUME_ABSOLUTE_SECONDS_ = 43200;
