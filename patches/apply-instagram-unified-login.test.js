'use strict';

const assert = require('node:assert/strict');
const { patchSource } = require('./apply-instagram-unified-login');

const FIXTURE = `"use strict";
let InstagramProvider = class InstagramProvider {
    constructor() {
        this.toolTip = 'Instagram must be business and connected to a Facebook page';
    }
    async generateAuthUrl() {
        const state = (0, make_secure_id_1.makeSecureId)(6);
        return {
            url: \`https://www.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/dialog/oauth\` +
                \`?client_id=\${process.env.FACEBOOK_APP_ID}\` +
                \`&redirect_uri=\${encodeURIComponent(\`\${process.env.FRONTEND_URL}/integrations/social/instagram\`)}\` +
                \`&state=\${state}\` +
                \`&scope=\${encodeURIComponent((0, automation_decorator_1.requestedScopes)(this).join(','))}\` +
                \`&auth_type=rerequest\`,
            codeVerifier: (0, make_secure_id_1.makeSecureId)(10),
            state,
        };
    }
    async authenticate(params) {
        const getAccessToken = await (await fetch(\`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/oauth/access_token\` +
            \`?client_id=\${process.env.FACEBOOK_APP_ID}\` +
            \`&redirect_uri=\${encodeURIComponent(\`\${process.env.FRONTEND_URL}/integrations/social/instagram\${params.refresh ? \`?refresh=\${params.refresh}\` : ''}\`)}\` +
            \`&client_secret=\${process.env.FACEBOOK_APP_SECRET}\` +
            \`&code=\${params.code}\`)).json();
        return getAccessToken;
    }
    async pages(token) {
        const [accessToken, userToken] = token.split('___');
        const seenPageIds = new Set();
        return [];
    }
    async fetchPageInformation(token, data) {
        const [accessToken, userToken] = token.split('___');
        const { access_token, ...all } = await (await fetch(\`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/\${data.pageId}?fields=access_token,name,picture.type(large)&access_token=\${accessToken}\`)).json();
        return { access_token };
    }
};
`;

function loadProvider(source) {
  const module = { exports: {} };
  const facebook_provider_1 = { META_GRAPH_API_VERSION: 'v25.0' };
  const make_secure_id_1 = { makeSecureId: (n) => 'x'.repeat(n) };
  const automation_decorator_1 = { requestedScopes: () => ['instagram_basic'] };
  const dayjs_1 = { default: () => ({ unix: () => 1000, add: () => ({ unix: () => 2000 }) }) };
  const wrapped = `${source}\nmodule.exports = { InstagramProvider };`;
  const fn = new Function(
    'module',
    'facebook_provider_1',
    'make_secure_id_1',
    'automation_decorator_1',
    'dayjs_1',
    wrapped
  );
  fn(module, facebook_provider_1, make_secure_id_1, automation_decorator_1, dayjs_1);
  return module.exports.InstagramProvider;
}

async function testUnifiedAuthUrl() {
  const Provider = loadProvider(patchSource(FIXTURE, 'fixture.js'));
  const provider = new Provider();
  process.env.INSTAGRAM_CONFIG_ID = '30282753531412420';
  process.env.FACEBOOK_APP_ID = '1211909048192897';
  process.env.FRONTEND_URL = 'https://postiz.app.cloudshiftsolutions.in';
  const result = await provider.generateAuthUrl();
  const url = new URL(result.url);
  assert.equal(url.searchParams.get('config_id'), '30282753531412420');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('override_default_response_type'), 'true');
  assert.equal(url.searchParams.get('scope'), null);
  assert.equal(url.searchParams.get('auth_type'), null);
  assert.equal(
    url.searchParams.get('redirect_uri'),
    'https://postiz.app.cloudshiftsolutions.in/integrations/social/instagram'
  );
}

async function testLegacyAuthUrl() {
  const Provider = loadProvider(patchSource(FIXTURE, 'fixture.js'));
  const provider = new Provider();
  delete process.env.INSTAGRAM_CONFIG_ID;
  process.env.FACEBOOK_APP_ID = '1211909048192897';
  process.env.FRONTEND_URL = 'https://postiz.app.cloudshiftsolutions.in';
  const result = await provider.generateAuthUrl();
  const url = new URL(result.url);
  assert.equal(url.searchParams.get('config_id'), null);
  assert.equal(url.searchParams.get('scope'), 'instagram_basic');
  assert.equal(url.searchParams.get('auth_type'), 'rerequest');
}

async function testAuthenticateExchange() {
  const Provider = loadProvider(patchSource(FIXTURE, 'fixture.js'));
  const provider = new Provider();
  process.env.INSTAGRAM_CONFIG_ID = '30282753531412420';
  process.env.FACEBOOK_APP_ID = '1211909048192897';
  process.env.FACEBOOK_APP_SECRET = 'secret';
  process.env.FRONTEND_URL = 'https://postiz.app.cloudshiftsolutions.in';
  provider.checkScopes = () => true;
  const calls = [];
  global.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/oauth/access_token')) {
      return {
        ok: true,
        json: async () => ({ access_token: 'sys-token' }),
      };
    }
    if (String(url).includes('/debug_token')) {
      return {
        ok: true,
        json: async () => ({
          data: { scopes: ['instagram_basic', 'instagram_content_publish'], expires_at: 0, user_id: '1' },
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({ id: '1', name: 'CloudShift' }),
    };
  };
  const result = await provider.authenticate({ code: 'abc', refresh: 'should-not-append' });
  const tokenCall = calls.find((url) => url.includes('/oauth/access_token'));
  assert.match(tokenCall, /client_id=1211909048192897/);
  assert.match(tokenCall, /client_secret=secret/);
  assert.match(
    decodeURIComponent(tokenCall),
    /redirect_uri=https:\/\/postiz\.app\.cloudshiftsolutions\.in\/integrations\/social\/instagram/
  );
  assert.doesNotMatch(decodeURIComponent(tokenCall), /refresh=/);
  assert.equal(result.accessToken, 'sys-token');
}

async function testPagesWithoutFacebookPage() {
  const Provider = loadProvider(patchSource(FIXTURE, 'fixture.js'));
  const provider = new Provider();
  process.env.INSTAGRAM_CONFIG_ID = '30282753531412420';
  process.env.INSTAGRAM_FALLBACK_ACCOUNT_IDS = '17841423701658307';
  global.fetch = async (url) => {
    if (String(url).includes('/me/assigned_instagram_accounts')) {
      return { ok: true, json: async () => ({ data: [] }) };
    }
    return {
      ok: true,
      json: async () => ({
        id: '17841423701658307',
        username: 'cloudshift',
        name: 'CloudShift',
        profile_picture_url: 'https://example.com/p.jpg',
      }),
    };
  };
  const pages = await provider.pages('sys-token___sys-token');
  assert.equal(pages.length, 1);
  assert.equal(pages[0].id, '17841423701658307');
  assert.equal(pages[0].pageId, '17841423701658307');
}

async function testFetchPageStoresSystemToken() {
  const Provider = loadProvider(patchSource(FIXTURE, 'fixture.js'));
  const provider = new Provider();
  process.env.INSTAGRAM_CONFIG_ID = '30282753531412420';
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      id: '17841423701658307',
      username: 'cloudshift',
      name: 'CloudShift',
      profile_picture_url: 'https://example.com/p.jpg',
    }),
  });
  const info = await provider.fetchPageInformation('sys-token', {
    id: '17841423701658307',
    pageId: '17841423701658307',
  });
  assert.equal(info.access_token, 'sys-token___sys-token');
}

async function run() {
  assert.equal(patchSource(FIXTURE, 'fixture.js').includes('config_id='), true);
  assert.equal(patchSource(patchSource(FIXTURE, 'fixture.js'), 'fixture.js').includes('authenticateUnifiedLogin'), true);
  await testUnifiedAuthUrl();
  await testLegacyAuthUrl();
  await testAuthenticateExchange();
  await testPagesWithoutFacebookPage();
  await testFetchPageStoresSystemToken();
  process.stdout.write('instagram unified login tests passed\n');
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
