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
