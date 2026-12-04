const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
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
