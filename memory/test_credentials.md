# Test Credentials

## Emergent Google Auth (OAuth-based)
This app uses Emergent Google OAuth — no app-managed passwords.

For testing without going through Google flow, use direct session token injection (see `/app/auth_testing.md`):

### Sample test setup via mongosh
```bash
mongosh --eval "
use('test_database');
var userId = 'test-user-' + Date.now();
var sessionToken = 'test_session_' + Date.now();
db.users.insertOne({
  user_id: userId,
  email: 'test.user@example.com',
  name: 'Test User',
  picture: '',
  created_at: new Date()
});
db.user_sessions.insertOne({
  user_id: userId,
  session_token: sessionToken,
  expires_at: new Date(Date.now() + 7*24*60*60*1000),
  created_at: new Date()
});
print('Session: ' + sessionToken);
"
```

Then test backend with:
```
curl -H "Authorization: Bearer <session_token>" {BACKEND_URL}/api/auth/me
```

## App URL
Frontend: https://456108b4-89a9-493e-8f8a-34cbb9d11470.preview.emergentagent.com
Backend API base: same domain + `/api`
