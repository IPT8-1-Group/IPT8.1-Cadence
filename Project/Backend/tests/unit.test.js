const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { isValidEmail, isValidPassword } = require('../src/utils/validators');
const { verifyKeyPair } = require('../src/utils/crypto');
const {
  validateCreateModule,
  validatePatchModule,
  validateLearningObjectives,
} = require('../src/middlewares/module.middleware');
const errorHandler = require('../src/middlewares/errohandling.middeleware');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test('validators pruefen E-Mail und Passwort', () => {
  assert.equal(isValidEmail('user@schule.ch'), true);
  assert.equal(isValidEmail('keine-mail'), false);
  assert.equal(isValidEmail(''), false);

  assert.equal(isValidPassword('Test1234!'), true);
  assert.equal(isValidPassword('kurz1'), false);
  assert.equal(isValidPassword('nurBuchstaben'), false);
});

test('verifyKeyPair erkennt gueltige und ungueltige RSA-Schluessel', () => {
  const pairA = crypto.generateKeyPairSync('rsa', {
    modulusLength: 1024,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const pairB = crypto.generateKeyPairSync('rsa', {
    modulusLength: 1024,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  assert.equal(verifyKeyPair(pairA.publicKey, pairA.privateKey), true);
  assert.equal(verifyKeyPair(pairA.publicKey, pairB.privateKey), false);
});

test('module.middleware validiert Create, Patch und Lernziele', () => {
  let called = false;
  const req1 = { body: { code: ' M306 ', title: ' Projekt ', description: 'Beschreibung' } };
  validateCreateModule(req1, mockRes(), () => { called = true; });
  assert.equal(called, true);
  assert.equal(req1.body.code, 'M306');

  const resBad = mockRes();
  validateCreateModule({ body: { code: '', title: '' } }, resBad, () => {});
  assert.equal(resBad.statusCode, 400);

  const resPatch = mockRes();
  validatePatchModule({ body: {} }, resPatch, () => {});
  assert.equal(resPatch.statusCode, 400);

  const resGoals = mockRes();
  validateLearningObjectives({ body: { learningObjectives: [''] } }, resGoals, () => {});
  assert.equal(resGoals.statusCode, 400);
});

test('errorHandler liefert einheitliches Fehlerformat', () => {
  const res = mockRes();
  errorHandler({ statusCode: 418, code: 'TEAPOT', message: 'Testfehler' }, {}, res, () => {});
  assert.equal(res.statusCode, 418);
  assert.deepEqual(res.body, { error: { code: 'TEAPOT', message: 'Testfehler' } });
});
