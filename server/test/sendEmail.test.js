const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
const nodemailer = require('nodemailer');
const {
  getEmailDeliveryConfiguration,
  sendEmail,
} = require('../src/utils/sendEmail');

test('requires a Resend API key and sender when Resend is selected', () => {
  const configuration = getEmailDeliveryConfiguration({
    EMAIL_PROVIDER: 'RESEND',
    RESEND_API_KEY: 're_test_key',
  });

  assert.equal(configuration.configured, false);
  assert.deepEqual(configuration.missingConfiguration, ['RESEND_FROM']);
});

test('sends email through the Resend HTTPS API when selected', async () => {
  const environmentKeys = ['EMAIL_PROVIDER', 'RESEND_API_KEY', 'RESEND_FROM'];
  const previousEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
  const originalPost = axios.post;
  let request;

  process.env.EMAIL_PROVIDER = 'RESEND';
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.RESEND_FROM = 'SeatLedger <notify@example.test>';
  axios.post = async (...args) => {
    request = args;
    return { data: { id: 'email_test_id' } };
  };

  try {
    const result = await sendEmail({
      to: 'student@example.test',
      subject: 'Fee reminder',
      html: '<p>Reminder</p>',
      text: 'Reminder',
    });

    assert.equal(request[0], 'https://api.resend.com/emails');
    assert.deepEqual(request[1].to, ['student@example.test']);
    assert.equal(request[1].from, 'SeatLedger <notify@example.test>');
    assert.equal(request[2].headers.Authorization, 'Bearer re_test_key');
    assert.deepEqual(result, {
      success: true,
      id: 'email_test_id',
      channel: 'EMAIL',
      simulated: false,
    });
  } finally {
    axios.post = originalPost;
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('reports Resend network timeouts clearly', async () => {
  const environmentKeys = ['EMAIL_PROVIDER', 'RESEND_API_KEY', 'RESEND_FROM'];
  const previousEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
  const originalPost = axios.post;

  Object.assign(process.env, {
    EMAIL_PROVIDER: 'RESEND',
    RESEND_API_KEY: 're_test_key',
    RESEND_FROM: 'SeatLedger <notify@example.test>',
  });
  axios.post = async () => {
    throw Object.assign(new Error('connect timed out'), { code: 'ETIMEDOUT' });
  };

  try {
    await assert.rejects(
      sendEmail({ to: 'student@example.test', subject: 'Test', text: 'Test' }),
      /Resend could not send email: Resend request timed out/
    );
  } finally {
    axios.post = originalPost;
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('does not simulate successful delivery in production when SMTP is not configured', async () => {
  const environmentKeys = [
    'EMAIL_PROVIDER',
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASS',
    'NODE_ENV',
    'AUTH_OTP_LOG',
  ];
  const previousEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));

  Object.assign(process.env, {
    EMAIL_PROVIDER: 'SMTP',
    NODE_ENV: 'production',
    AUTH_OTP_LOG: 'true',
  });
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;

  try {
    await assert.rejects(
      sendEmail({ to: 'student@example.test', subject: 'Test', text: 'Test' }),
      /Email provider is not configured/
    );
  } finally {
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('surfaces SMTP timeouts in production and bounds the transport wait', async () => {
  const environmentKeys = [
    'EMAIL_PROVIDER',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'NODE_ENV',
    'AUTH_OTP_LOG',
  ];
  const previousEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
  const originalCreateTransport = nodemailer.createTransport;
  let transportConfig;

  Object.assign(process.env, {
    EMAIL_PROVIDER: 'SMTP',
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'sender@example.test',
    SMTP_PASS: 'test-password',
    NODE_ENV: 'production',
    AUTH_OTP_LOG: 'true',
  });
  nodemailer.createTransport = (config) => {
    transportConfig = config;
    return {
      sendMail: async () => {
        throw Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' });
      },
    };
  };

  try {
    await assert.rejects(
      sendEmail({ to: 'student@example.test', subject: 'Test', text: 'Test' }),
      /SMTP connection timed out/
    );
    assert.equal(transportConfig.connectionTimeout, 10000);
    assert.equal(transportConfig.greetingTimeout, 10000);
    assert.equal(transportConfig.socketTimeout, 30000);
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('uses the configured Gmail SMTP host and port', async () => {
  const environmentKeys = [
    'EMAIL_PROVIDER',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM',
    'NODE_ENV',
  ];
  const previousEnvironment = new Map(environmentKeys.map((key) => [key, process.env[key]]));
  const originalCreateTransport = nodemailer.createTransport;
  let transportConfig;
  let sentMessage;

  Object.assign(process.env, {
    EMAIL_PROVIDER: 'SMTP',
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'sender@gmail.com',
    SMTP_PASS: 'gmail-app-password',
    SMTP_FROM: 'SeatLedger <sender@gmail.com>',
    NODE_ENV: 'production',
  });
  nodemailer.createTransport = (config) => {
    transportConfig = config;
    return {
      sendMail: async (message) => {
        sentMessage = message;
        return { messageId: 'smtp_test_id' };
      },
    };
  };

  try {
    const result = await sendEmail({
      to: 'student@example.test',
      subject: 'Fee reminder',
      html: '<p>Reminder</p>',
      text: 'Reminder',
    });

    assert.equal(transportConfig.host, 'smtp.gmail.com');
    assert.equal(transportConfig.port, 587);
    assert.equal(transportConfig.secure, false);
    assert.equal(transportConfig.auth.user, 'sender@gmail.com');
    assert.equal(transportConfig.connectionTimeout, 10000);
    assert.equal(transportConfig.greetingTimeout, 10000);
    assert.equal(transportConfig.socketTimeout, 30000);
    assert.equal(sentMessage.to, 'student@example.test');
    assert.equal(result.id, 'smtp_test_id');
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    for (const [key, value] of previousEnvironment) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
