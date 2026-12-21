'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PATCH_MARKER = 'authenticateUnifiedLogin';

const TARGETS = [
  '/app/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/instagram.provider.js',
  '/app/apps/orchestrator/dist/libraries/nestjs-libraries/src/integrations/social/instagram.provider.js',
];

const HELPERS = `
    unifiedLoginEnabled() {
        return !!process.env.INSTAGRAM_CONFIG_ID;
    }
    unifiedLoginRedirectUri() {
        const frontend = String(process.env.FRONTEND_URL || '').replace(/\\/$/, '');
        const base = frontend.indexOf('https') === -1 ? \`https://redirectmeto.com/\${frontend}\` : frontend;
        return \`\${base}/integrations/social/instagram\`;
    }
    async graphRequest(url) {
        const response = await fetch(url);
        const body = await response.json().catch(() => ({}));
        if (!response.ok || body?.error) {
            throw new Error(body?.error?.message || \`Meta Graph API error (\${response.status})\`);
        }
        return body;
    }
    async authenticateUnifiedLogin(params) {
        let accessToken;
        try {
            ({ access_token: accessToken } = await this.graphRequest(
                \`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/oauth/access_token\` +
                    \`?client_id=\${encodeURIComponent(process.env.FACEBOOK_APP_ID || '')}\` +
                    \`&redirect_uri=\${encodeURIComponent(this.unifiedLoginRedirectUri())}\` +
                    \`&client_secret=\${encodeURIComponent(process.env.FACEBOOK_APP_SECRET || '')}\` +
                    \`&code=\${encodeURIComponent(params.code || '')}\`
            ));
        }
        catch (err) {
            return err.message;
        }
        if (!accessToken) {
            return 'Meta did not return an access token';
        }
        let data;
        try {
            ({ data } = await this.graphRequest(
                \`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/debug_token\` +
                    \`?input_token=\${encodeURIComponent(accessToken)}\` +
                    \`&access_token=\${encodeURIComponent(\`\${process.env.FACEBOOK_APP_ID}|\${process.env.FACEBOOK_APP_SECRET}\`)}\`
            ));
        }
        catch (err) {
            return err.message;
        }
        const granted = new Set(Array.isArray(data?.scopes) ? data.scopes : []);
        for (const item of data?.granular_scopes || []) {
            if (item?.scope) {
                granted.add(item.scope);
            }
        }
        this.checkScopes(['instagram_basic', 'instagram_content_publish'], Array.from(granted));
        let id;
        let name;
        try {
            ({ id, name } = await this.graphRequest(
                \`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/me?fields=id,name&access_token=\${encodeURIComponent(accessToken)}\`
            ));
        }
        catch {
        }
        if (!id && !data?.user_id) {
            return 'Could not read the Meta system user for this token';
        }
        return {
            id: id || data.user_id,
            name: name || 'Instagram',
            accessToken,
            refreshToken: accessToken,
            expiresIn: data?.expires_at
                ? data.expires_at - (0, dayjs_1.default)().unix()
                : (0, dayjs_1.default)().add(10, 'years').unix() - (0, dayjs_1.default)().unix(),
            picture: '',
            username: '',
            scopes: Array.from(granted),
        };
    }
    async unifiedLoginPages(accessToken) {
        const accounts = [];
        const seen = new Set();
        let nextUrl =
            \`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/me/assigned_instagram_accounts\` +
                \`?fields=id,username&limit=100&access_token=\${encodeURIComponent(accessToken)}\`;
        while (nextUrl) {
            const response = await this.graphRequest(nextUrl);
            for (const account of response.data || []) {
                if (account?.id && !seen.has(String(account.id))) {
                    seen.add(String(account.id));
                    accounts.push(account);
                }
            }
            const pagingNext = response.paging?.next;
            nextUrl =
                typeof pagingNext === 'string' && pagingNext.startsWith('https://graph.facebook.com/')
                    ? pagingNext
                    : undefined;
        }
        if (!accounts.length) {
            const fallbackIds = String(process.env.INSTAGRAM_FALLBACK_ACCOUNT_IDS || '')
                .split(',')
                .map((value) => value.trim())
                .filter((value) => /^\\d+$/.test(value));
            for (const fallbackId of fallbackIds) {
                try {
                    const account = await this.graphRequest(
                        \`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/\${fallbackId}?fields=id,username&access_token=\${encodeURIComponent(accessToken)}\`
                    );
                    if (account?.id && !seen.has(String(account.id))) {
                        seen.add(String(account.id));
                        accounts.push({
                            id: String(account.id),
                            username: account.username,
                        });
                    }
                }
                catch {
                }
            }
        }
        return Promise.all(accounts.map(async (account) => {
            let info = {};
            try {
                info = await this.graphRequest(
                    \`https://graph.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/\${encodeURIComponent(String(account.id))}?fields=username,name,profile_picture_url&access_token=\${encodeURIComponent(accessToken)}\`
                );
            }
            catch {
            }
            return {
                pageId: String(account.id),
                id: String(account.id),
                name: info.name || info.username || account.username || String(account.id),
                picture: { data: { url: info.profile_picture_url || undefined } },
            };
        }));
    }
`;

function fail(message) {
  throw new Error(message);
}

function patchSource(source, filePath) {
  source = String(source).replace(/\r\n/g, '\n');
  if (source.includes(PATCH_MARKER)) {
    return source;
  }

  if (!source.includes('async generateAuthUrl()')) {
    fail(`${filePath}: missing generateAuthUrl`);
  }
  if (!source.includes('async authenticate(params)')) {
    fail(`${filePath}: missing authenticate`);
  }
  if (!source.includes('async pages(token)')) {
    fail(`${filePath}: missing pages`);
  }
  if (!source.includes('async fetchPageInformation(token, data)')) {
    fail(`${filePath}: missing fetchPageInformation`);
  }

  let next = source.replace(
    '    async generateAuthUrl() {\n        const state = (0, make_secure_id_1.makeSecureId)(6);\n        return {',
    `${HELPERS}    async generateAuthUrl() {\n        const state = (0, make_secure_id_1.makeSecureId)(6);\n        if (this.unifiedLoginEnabled()) {\n            return {\n                url: \`https://www.facebook.com/\${facebook_provider_1.META_GRAPH_API_VERSION}/dialog/oauth\` +\n                    \`?client_id=\${encodeURIComponent(process.env.FACEBOOK_APP_ID || '')}\` +\n                    \`&redirect_uri=\${encodeURIComponent(this.unifiedLoginRedirectUri())}\` +\n                    \`&response_type=code\` +\n                    \`&config_id=\${encodeURIComponent(process.env.INSTAGRAM_CONFIG_ID)}\` +\n                    \`&override_default_response_type=true\` +\n                    \`&state=\${state}\`,\n                codeVerifier: (0, make_secure_id_1.makeSecureId)(10),\n                state,\n            };\n        }\n        return {`
  );

  if (next === source) {
    fail(`${filePath}: generateAuthUrl replacement did not match`);
  }

  const authenticateNeedle =
    '    async authenticate(params) {\n        const getAccessToken = await (await fetch(`https://graph.facebook.com/${facebook_provider_1.META_GRAPH_API_VERSION}/oauth/access_token` +';
  if (!next.includes(authenticateNeedle)) {
    fail(`${filePath}: authenticate needle did not match`);
  }
  next = next.replace(
    authenticateNeedle,
    '    async authenticate(params) {\n        if (this.unifiedLoginEnabled()) {\n            return this.authenticateUnifiedLogin(params);\n        }\n        const getAccessToken = await (await fetch(`https://graph.facebook.com/${facebook_provider_1.META_GRAPH_API_VERSION}/oauth/access_token` +'
  );

  const pagesNeedle =
    "    async pages(token) {\n        const [accessToken, userToken] = token.split('___');\n        const seenPageIds = new Set();";
  if (!next.includes(pagesNeedle)) {
    fail(`${filePath}: pages needle did not match`);
  }
  next = next.replace(
    pagesNeedle,
    "    async pages(token) {\n        const [accessToken, userToken] = token.split('___');\n        if (this.unifiedLoginEnabled()) {\n            return this.unifiedLoginPages(accessToken);\n        }\n        const seenPageIds = new Set();"
  );

  const fetchNeedle =
    "    async fetchPageInformation(token, data) {\n        const [accessToken, userToken] = token.split('___');\n        const { access_token, ...all } = await (await fetch(`https://graph.facebook.com/${facebook_provider_1.META_GRAPH_API_VERSION}/${data.pageId}?fields=access_token,name,picture.type(large)&access_token=${accessToken}`)).json();";
  if (!next.includes(fetchNeedle)) {
    fail(`${filePath}: fetchPageInformation needle did not match`);
  }
  next = next.replace(
    fetchNeedle,
    "    async fetchPageInformation(token, data) {\n        const [accessToken, userToken] = token.split('___');\n        if (this.unifiedLoginEnabled()) {\n            const { id, name, profile_picture_url, username } = await this.graphRequest(`https://graph.facebook.com/${facebook_provider_1.META_GRAPH_API_VERSION}/${encodeURIComponent(String(data.id))}?fields=id,username,name,profile_picture_url&access_token=${encodeURIComponent(accessToken)}`);\n            return {\n                id,\n                name: name || username,\n                picture: profile_picture_url || '',\n                access_token: accessToken + '___' + accessToken,\n                username,\n            };\n        }\n        const { access_token, ...all } = await (await fetch(`https://graph.facebook.com/${facebook_provider_1.META_GRAPH_API_VERSION}/${data.pageId}?fields=access_token,name,picture.type(large)&access_token=${accessToken}`)).json();"
  );

  next = next.replace(
    "        this.toolTip = 'Instagram must be business and connected to a Facebook page';",
    "        this.toolTip = process.env.INSTAGRAM_CONFIG_ID\n            ? 'Connect Instagram with Meta Unified Login'\n            : 'Instagram must be business and connected to a Facebook page';"
  );

  if (!next.includes(PATCH_MARKER)) {
    fail(`${filePath}: patch marker missing after rewrite`);
  }
  if (!next.includes('config_id=')) {
    fail(`${filePath}: config_id missing after rewrite`);
  }
  return next;
}

function patchFile(filePath) {
  if (!fs.existsSync(filePath)) {
    fail(`Missing compiled Instagram provider: ${filePath}`);
  }
  const original = fs.readFileSync(filePath, 'utf8');
  const patched = patchSource(original, filePath);
  if (patched !== original) {
    fs.writeFileSync(filePath, patched);
  }
  return patched !== original;
}

function defaultTargets() {
  const fromEnv = process.env.INSTAGRAM_PROVIDER_FILES;
  if (fromEnv) {
    return fromEnv.split(path.delimiter).filter(Boolean);
  }
  return TARGETS;
}

function main() {
  const targets = process.argv.slice(2);
  const files = targets.length ? targets : defaultTargets();
  let changed = 0;
  for (const filePath of files) {
    if (patchFile(filePath)) {
      changed += 1;
    }
    process.stdout.write(`patched ${filePath}\n`);
  }
  process.stdout.write(`instagram unified login applied to ${files.length} file(s), ${changed} updated\n`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

module.exports = { patchSource, patchFile, PATCH_MARKER };
