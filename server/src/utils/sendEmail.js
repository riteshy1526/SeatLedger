const axios = require('axios');
const nodemailer = require('nodemailer');
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

let transporter;

function isConfiguredValue(value) {
  const normalized = String(value || '').trim();
  return Boolean(normalized) && !/(^your_|yourprovider\.com|example\.com|placeholder)/i.test(normalized);
}

function getEmailDeliveryConfiguration(env = process.env) {
  const provider = String(env.EMAIL_PROVIDER || 'SMTP').trim().toUpperCase();
  const requiredVariables = provider === 'RESEND'
    ? ['RESEND_API_KEY', 'RESEND_FROM']
    : provider === 'SMTP'
      ? ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']
      : [];
  const missingConfiguration = requiredVariables.filter((name) => !isConfiguredValue(env[name]));
  if (!requiredVariables.length) missingConfiguration.push('EMAIL_PROVIDER');

  return {
    provider,
    configured: missingConfiguration.length === 0,
    missingConfiguration,
  };
}

function getTransporter() {
  const emailConfiguration = getEmailDeliveryConfiguration();
  if (emailConfiguration.provider !== 'SMTP' || !emailConfiguration.configured) {
    return null;
  }
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 587);
    const cleanPass = String(process.env.SMTP_PASS || '').replace(/\s+/g, '').replace(/["']/g, '');
    const config = {
      host: process.env.SMTP_HOST.trim(),
      port,
      secure: process.env.SMTP_SECURE === 'true' || port === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 30000,
      auth: {
        user: process.env.SMTP_USER.trim(),
        pass: cleanPass,
      },
      ...(!process.env.SMTP_HOST.toLowerCase().includes('gmail') && {
          tls: {
            rejectUnauthorized: false,
          },
      }),
    };

    transporter = nodemailer.createTransport(config);
  }
  return transporter;
}

async function sendWithResend({ to, subject, html, text }) {
  const { configured, missingConfiguration } = getEmailDeliveryConfiguration();
  if (!configured) {
    throw new Error(`Missing email configuration: ${missingConfiguration.join(', ')}.`);
  }

  try {
    const response = await axios.post('https://api.resend.com/emails', {
      from: process.env.RESEND_FROM.trim(),
      to: [to],
      subject,
      html,
      text,
    }, {
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
        'Content-Type': 'application/json',
      },
      timeout: 10000,
    });

    return { success: true, id: response.data?.id, channel: 'EMAIL', simulated: false };
  } catch (error) {
    const message = ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code)
      ? 'Resend request timed out'
      : error.response?.data?.message || error.message;
    console.error('[Resend Email Error]:', message);
    throw new Error(`Resend could not send email: ${message}`);
  }
}

async function sendEmail({ to, subject, html, text }) {
  const emailConfiguration = getEmailDeliveryConfiguration();
  if (emailConfiguration.provider === 'RESEND') {
    return sendWithResend({ to, subject, html, text });
  }
  if (emailConfiguration.provider !== 'SMTP') {
    throw new Error('EMAIL_PROVIDER must be set to SMTP or RESEND.');
  }

  const mailTransporter = getTransporter();
  if (!mailTransporter) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`Email provider is not configured. Missing: ${emailConfiguration.missingConfiguration.join(', ')}.`);
    }
    return { success: true, id: `email_mock_${Date.now()}`, channel: 'EMAIL', simulated: true };
  }

  try {
    const info = await mailTransporter.sendMail({
      from: process.env.SMTP_FROM || `"SeatLedger" <${process.env.SMTP_USER}>`,
      to,
      subject,
      text,
      html,
    });
    return { success: true, id: info.messageId, channel: 'EMAIL', simulated: false };
  } catch (mailError) {
    const timedOut = ['ETIMEDOUT', 'ECONNABORTED'].includes(mailError.code)
      || /timed?\s*out|timeout/i.test(mailError.message);
    const message = timedOut
      ? 'SMTP connection timed out. Check the SMTP host, port, and network access.'
      : mailError.message;
    console.error('[SMTP Mail Error]:', message);
    transporter = null;
    if (process.env.NODE_ENV !== 'production') {
      console.warn(`[SMTP Fallback] Mail send failed (${mailError.message}). Using dev OTP mode.`);
      return {
        success: true,
        id: `fallback_${Date.now()}`,
        channel: 'EMAIL',
        simulated: true,
        warning: mailError.message,
      };
    }
    throw new Error(`SMTP could not send email: ${message}`, { cause: mailError });
  }
}

module.exports = { getEmailDeliveryConfiguration, sendEmail };
 