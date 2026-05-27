#!/usr/bin/env node

// User data
const users = [
    {
      firstName: 'Okta Import App',
      lastName: 'Gorman',
      email: 'jkehnast@wedgewoodpharmacy.com',
      salt: 'pwxb1yjwfpa6jcV0XKBtau', // Data for hashed password scenario
      hashedPassword: 'MnDMlKOOxMY4Tc.7wgpqFoAPYKi5wSe', // Data for hashed password scenario
      login: 'gorm009'
    }
  ];
  
  // Get environment variables
  const oktaDomain = process.env.OKTA_ORG_URL;
  const accessToken = process.env.OKTA_ACCESS_TOKEN;
  
  if (!oktaDomain || !accessToken) {
    console.error('\x1b[31m❌ Error:\x1b[0m OKTA_ORG_URL and OKTA_ACCESS_TOKEN environment variables are required');
    console.error('\nExample:');
    console.error('  export OKTA_ORG_URL="https://example.okta.com"');
    console.error('  export OKTA_ACCESS_TOKEN="your_access_token_here"');
    console.error('  node import-users-cli.js');
    process.exit(1);
  }
  
  // Normalize domain
  const domain = oktaDomain.replace(/https?:\/\//, '').replace(/\/$/, '');

  // OAuth tokens are JWTs (contain dots); Okta API tokens use SSWS
  function getAuthorizationHeader(token) {
    return token.includes('.') ? `Bearer ${token}` : `SSWS ${token}`;
  }

  async function readResponseJson(response) {
    const text = await response.text();
    if (!text.trim()) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { errorSummary: text.slice(0, 500) };
    }
  }

  function formatApiError(data, response) {
    if (data?.errorSummary) return data.errorSummary;
    if (data?.errorCauses?.length) {
      return data.errorCauses.map((c) => c.errorSummary).join('; ');
    }
    return `HTTP ${response.status} ${response.statusText}`;
  }

  function userLogin(user) {
    return user.login || user.email;
  }

  // POST body per Okta Users API: hook.type must be "default" on create (not hook id).
  // Okta returns provider IMPORT + hook id/type on the response after create.
  function buildPasswordImportHookCredentials() {
    return {
      provider: {
        type: 'IMPORT',
        name: 'IMPORT'
      },
      password: {
        hook: {
          type: 'default'
        }
      }
    };
  }

  function logPasswordImportCredentialState(data) {
    const creds = data?.credentials;
    if (!creds) {
      console.log('   \x1b[33mWarning: response has no credentials object\x1b[0m');
      return;
    }
    const provider = creds.provider?.type ?? '(missing)';
    const hook = creds.password?.hook;
    const hookInfo = hook
      ? `${hook.type} (id: ${hook.id})`
      : '{}';
    console.log(
      `   \x1b[90mstatus: ${data.status}, provider: ${provider}, password.hook: ${hookInfo}\x1b[0m`
    );
    if (provider !== 'IMPORT') {
      console.log(
        '   \x1b[33mExpected credentials.provider.type IMPORT for password-import hook sign-in\x1b[0m'
      );
    }
  }

  // Check for command-line flags
  const args = process.argv.slice(2);
  const isStaged = args.includes('--staged');
  const isHook = args.includes('--hook');
  const isHookStaged = args.includes('--hook-staged');
  
  async function importUsersWithCredentials() {
    let createdCount = 0;
    let failureCount = 0;
  
    console.log('\n\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log('\x1b[36mOkta User Importer - Active Users (With Credentials)\x1b[0m');
    console.log('\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log(`\nStarting import of \x1b[1m${users.length}\x1b[0m users...\n`);
  
    for (const user of users) {
      const query = new URLSearchParams({
        activate: 'true'
      }).toString();
  
      const body = {
        profile: {
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          login: user.email
        },
        credentials: {
          password: {
            hash: {
              algorithm: 'BCRYPT',
              workFactor: 10,
              salt: user.salt,
              value: user.hashedPassword
            }
          }
        }
      };
  
      try {
        const response = await fetch(
          `https://${domain}/api/v1/users?${query}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': getAuthorizationHeader(accessToken)
            },
            body: JSON.stringify(body)
          }
        );

        const data = await readResponseJson(response);

        if (!response.ok) {
          console.log(`\x1b[31m❌ Failed to create ${user.email}\x1b[0m`);
          console.log(`   \x1b[90mError: ${formatApiError(data, response)}\x1b[0m`);
          failureCount++;
        } else {
          console.log(`\x1b[32m✓ Created user: ${user.firstName} ${user.lastName} (${user.email})\x1b[0m`);
          createdCount++;
        }
      } catch (error) {
        console.log(`\x1b[31m❌ Error creating ${user.email}\x1b[0m`);
        console.log(`   \x1b[90mError: ${error.message}\x1b[0m`);
        failureCount++;
      }
    }
  
    // Display summary
    console.log('\n\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log('\x1b[36mImport Summary\x1b[0m');
    console.log('\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log(`Total users created: \x1b[32m${createdCount}\x1b[0m`);
    console.log(`Total failures: \x1b[31m${failureCount}\x1b[0m`);
    console.log(`Total processed: \x1b[1m${createdCount + failureCount}\x1b[0m\n`);
  }
  
  async function importStagedUsers() {
    let createdCount = 0;
    let failureCount = 0;
  
    console.log('\n\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log('\x1b[36mOkta User Importer - Staged Users (No Credentials)\x1b[0m');
    console.log('\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log(`\nStarting import of \x1b[1m${users.length}\x1b[0m users...\n`);
  
    for (const user of users) {
      const query = new URLSearchParams({
        activate: 'false'
      }).toString();
  
      const body = {
        profile: {
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          login: user.login
        }
      };
  
      try {
        const response = await fetch(
          `https://${domain}/api/v1/users?${query}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': getAuthorizationHeader(accessToken)
            },
            body: JSON.stringify(body)
          }
        );

        const data = await readResponseJson(response);

        if (!response.ok) {
          console.log(`\x1b[31m❌ Failed to create ${user.email}\x1b[0m`);
          console.log(`   \x1b[90mError: ${formatApiError(data, response)}\x1b[0m`);
          failureCount++;
        } else {
          console.log(`\x1b[32m✓ Created user: ${user.firstName} ${user.lastName} (${user.email})\x1b[0m`);
          createdCount++;
        }
      } catch (error) {
        console.log(`\x1b[31m❌ Error creating ${user.email}\x1b[0m`);
        console.log(`   \x1b[90mError: ${error.message}\x1b[0m`);
        failureCount++;
      }
    }
  
    // Display summary
    console.log('\n\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log('\x1b[36mImport Summary\x1b[0m');
    console.log('\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log(`Total users created: \x1b[32m${createdCount}\x1b[0m`);
    console.log(`Total failures: \x1b[31m${failureCount}\x1b[0m`);
    console.log(`Total processed: \x1b[1m${createdCount + failureCount}\x1b[0m\n`);
  }
  
  async function importUsersWithHook() {
    let createdCount = 0;
    let failureCount = 0;
    const activateOnCreate = isHookStaged ? 'false' : 'true';

    console.log('\n\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log(
      isHookStaged
        ? '\x1b[36mOkta User Importer - Staged Users (Password Import Hook)\x1b[0m'
        : '\x1b[36mOkta User Importer - Active Users (With Inline Hook)\x1b[0m'
    );
    console.log('\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log(`\nStarting import of \x1b[1m${users.length}\x1b[0m users...\n`);
    if (isHookStaged) {
      console.log(
        '\x1b[90mUsing activate=false (STAGED). Some orgs require this for the password-import hook on first sign-in.\x1b[0m\n'
      );
    }
  
    for (const user of users) {
      const query = new URLSearchParams({
        activate: activateOnCreate,
        provider: 'true'
      }).toString();
  
      const body = {
        profile: {
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          login: userLogin(user)
        },
        credentials: buildPasswordImportHookCredentials()
      };
  
      try {
        const response = await fetch(
          `https://${domain}/api/v1/users?${query}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': getAuthorizationHeader(accessToken)
            },
            body: JSON.stringify(body)
          }
        );

        const data = await readResponseJson(response);

        if (!response.ok) {
          console.log(`\x1b[31m❌ Failed to create ${user.email}\x1b[0m`);
          console.log(`   \x1b[90mError: ${formatApiError(data, response)}\x1b[0m`);
          failureCount++;
        } else {
          console.log(`\x1b[32m✓ Created user: ${user.firstName} ${user.lastName} (${user.email})\x1b[0m`);
          logPasswordImportCredentialState(data);
          if (data?.id) {
            console.log(
              `   \x1b[90mVerify: GET /api/v1/users/${data.id}?expand=credentials\x1b[0m`
            );
          }
          createdCount++;
        }
      } catch (error) {
        console.log(`\x1b[31m❌ Error creating ${user.email}\x1b[0m`);
        console.log(`   \x1b[90mError: ${error.message}\x1b[0m`);
        failureCount++;
      }
    }
  
    // Display summary
    console.log('\n\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log('\x1b[36mImport Summary\x1b[0m');
    console.log('\x1b[36m' + '='.repeat(50) + '\x1b[0m');
    console.log(`Total users created: \x1b[32m${createdCount}\x1b[0m`);
    console.log(`Total failures: \x1b[31m${failureCount}\x1b[0m`);
    console.log(`Total processed: \x1b[1m${createdCount + failureCount}\x1b[0m\n`);
  }
  
  // Run the appropriate import function
  let importFn;
  if (isHook || isHookStaged) {
    importFn = importUsersWithHook;
  } else if (isStaged) {
    importFn = importStagedUsers;
  } else {
    importFn = importUsersWithCredentials;
  }
  
  importFn().catch(error => {
    console.error('\x1b[31m❌ Fatal error:\x1b[0m', error.message);
    process.exit(1);
  });
  