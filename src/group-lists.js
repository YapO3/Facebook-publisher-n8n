// [RULE: publisher.group-lists]
function normalizeGroupUrl(value) {
  return String(value || '').trim().toLowerCase().replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '');
}

function resolveSavedGroup(candidate, savedGroups) {
  const requested = candidate && typeof candidate === 'object' ? candidate : {};
  const groups = Array.isArray(savedGroups) ? savedGroups : [];
  const requestedId = String(requested.groupId || requested.id || '').trim();
  if (requestedId) {
    const byId = groups.find(group => String(group.id) === requestedId);
    if (byId) return byId;
  }
  const requestedUrl = normalizeGroupUrl(requested.url || requested.groupUrl);
  return requestedUrl ? groups.find(group => normalizeGroupUrl(group.url) === requestedUrl) || null : null;
}

function groupAccountEligibility(candidate, savedGroups, accountId) {
  const group = resolveSavedGroup(candidate, savedGroups);
  if (!group) return { known: false, linked: true, group: null };
  const linkedAccounts = Array.isArray(group.accounts) ? group.accounts.map(String) : [];
  return { known: true, linked: linkedAccounts.includes(String(accountId || '')), group };
}

module.exports = { normalizeGroupUrl, resolveSavedGroup, groupAccountEligibility };
