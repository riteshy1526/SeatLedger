function getPublicBaseUrl(configuredUrl = process.env.APP_BASE_URL) {
  if (!configuredUrl) return null;

  try {
    const url = new URL(configuredUrl);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function getReminderPaymentLink(baseUrl, feeId) {
  const publicBaseUrl = getPublicBaseUrl(baseUrl);
  return publicBaseUrl ? `${publicBaseUrl}/pay/${feeId}` : null;
}

module.exports = { getPublicBaseUrl, getReminderPaymentLink };
