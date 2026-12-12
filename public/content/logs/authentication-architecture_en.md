# Separate Firebase Admin Login

If you sign in to a service and to its admin page with different accounts in the same browser, the later login replaces the earlier one. Firebase Auth keeps only one signed-in user per app instance. PriSincera had to deal with this when it moved user accounts to Google login. The fix was to initialize a second Firebase app under a different name and use it only for admin login.

---

## The Problem Encountered: Two Logins Push Each Other Out

During the process of unifying our authentication system, our architectural Achilles' heel emerged as the **Admin Backend (`AdminDashboard`)**.

For security reasons, this backend has powerful privileges to view and manage all user data. Administrators sign in with **an email and password or a Google account**, and the server then checks that they are **a pre-approved administrator**.

However, Firebase Auth keeps only **one** signed-in user per app instance. With just the default instance, the browser's storage also holds only one login.

This led to a peculiar bug:
1. A regular user completes Google login with their own account.
2. While in this state, they attempt to access the administrator (admin) dashboard and log in with an admin account via email.
3. The Google session token in the browser's storage is forcibly overwritten by the admin session token.
4. Upon returning to the user's browser tab, sessions became corrupted, leading to the account being mistakenly recognized with admin privileges, or frequent forced logouts (kicks) due to lack of authorization.

This was a severe session entanglement where two completely distinct roles, 'regular user' and 'secure administrator,' could not coexist in isolation within a single browser.

---

## Session Isolation Architecture

To perfectly isolate session tokens at the browser level, we adopted Firebase's multi-application initialization technique and designed a **dual-security track that physically separates sessions**.

```text
  +-------------------------------------------------------------------------+
  |                      [ Client Browser Storage ]                         |
  |                                                                         |
  |  Default App Session (Google Login) ----> ID Token ----> User API       |
  |  Admin App Session (Email or Google) ---> Admin Token -> Admin API      |
  +-------------------------------------------------------------------------+
                                       |
                                       v
  +-------------------------------------------------------------------------+
  |                      [ Backend Security Gateway ]                       |
  |                                                                         |
  |  User API (/api/study) ---------> firebase-admin.verifyIdToken()        |
  |  Admin API (/admin/api) --------> Super Admin Role Verification         |
  +-------------------------------------------------------------------------+
```

### 1. Multi-Firebase App Initialization (Separating `adminApp`)
On all screens accessed by regular users, we confined the Google social authentication session to be maintained through the existing `[DEFAULT]` Firebase instance.
When entering the secure area, `AdminDashboard.jsx`, we instantly launched multiple independent instances specifically for administrators, each with a distinct label.

```javascript
// Session isolation initialization inside AdminDashboard.jsx
import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, setPersistence, browserSessionPersistence } from 'firebase/auth';

const firebaseConfig = { /* ... */ };

// Explicitly secure the isolated adminApp namespace to avoid conflicts with the DEFAULT instance
const adminApp = getApps().find(app => app.name === 'adminApp') 
  || initializeApp(firebaseConfig, 'adminApp');

const adminAuth = getAuth(adminApp);
// End the admin login when the tab is closed
setPersistence(adminAuth, browserSessionPersistence);
```

Through this advanced isolation technique, Firebase **physically separates and preserves** the `firebase:authUser:...:[DEFAULT]` key and the `firebase:authUser:...:adminApp` key as **completely independent, unique records** in the browser's storage. This was the moment when the back-office administrator session could peacefully and robustly coexist without being overwritten, even while a regular user maintained their Google login.

### 2. Fortifying Backend Security Middleware
With authentication sessions intricately isolated on the client side, the backend API gateway also activated a corresponding multi-layered defense system.

*   **User-Specific Routers (`pacenote-api.mjs`, `study-api.mjs`):**
    When frontend API calls are made, the integrity of the Google authentication-based Firebase ID Token received in the header is verified in real-time using `verifyIdToken()`.
    ```javascript
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    req.user = { uid: decodedToken.uid };
    ```
    This verification ensures data isolation, preventing queries from accessing user data other than the unique `uid` obtained.

*   **Admin-Specific Router (`admin-api.mjs`):**
    The Firebase ID Token from an admin login is also verified with `verifyIdToken()`. Because it comes from the same Firebase project, the app name does not tell an administrator apart from a regular user. The role check on the server does. Only accounts on the approved administrator list get through, and only the `super_admin` role can change administrator accounts.

---

## Lesson Learned: Session Design from a Builder's Perspective

Simply "using the default login functions supported by a library" is very easy. However, as service architectures gradually evolve and various permission levels become intertwined – such as **back-office, cron pipelines, and third-party integrations** – the security responsibility to deeply control even the browser's storage follows.

The core of this design is that AuthContext manages Google login for users in one place, while admin login lives in a separate Firebase app.