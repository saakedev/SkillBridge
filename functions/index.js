const { onRequest } = require("firebase-functions/https");
const cors = require("cors");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");
const {
  AuthError,
  bearerToken,
  allowedReturnOrigin,
  createOAuthState,
  packOAuthCookie,
  readCookie,
  safeEqual,
  signSession,
  unpackOAuthCookie,
  verifySession,
} = require("./lib/session");
const { learningRoadmap, scoreResume, skillGap } = require("./lib/analysis");
const { publicGitHubSnapshot } = require("./lib/github");
const { toPublicProfile, usernameFromPath } = require("./lib/public-profile");

// Initialize Firebase Admin SDK
admin.initializeApp();
const db = admin.firestore();

// Deployment configuration. Values come from functions/.env (see
// functions/.env.example); the fallbacks match the original deployment.
const splitList = (value) => String(value || '')
  .split(',')
  .map((item) => item.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://skillbridge-career-dev.web.app').replace(/\/+$/, '');
const API_BASE_URL = (process.env.API_BASE_URL || FRONTEND_URL).replace(/\/+$/, '');
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? splitList(process.env.ALLOWED_ORIGINS)
  : ['https://skillbridge-career-dev.web.app', 'https://skillbridgev1.vercel.app', 'http://localhost:3000'];
// The OAuth client id is public (it appears in the GitHub authorize URL).
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || 'Ov23liDhBul8KpUPT8w3';

// Data validation schemas
const validateUser = (userData) => {
  const required = ['id', 'username', 'email', 'name', 'avatarUrl'];
  for (const field of required) {
    if (!userData[field]) {
      throw new Error(`Missing required field: ${field}`);
    }
  }
  
  // Validate data types and formats
  if (typeof userData.id !== 'string' || userData.id.length === 0) {
    throw new Error('User ID must be a non-empty string');
  }
  
  if (typeof userData.username !== 'string' || userData.username.length < 1 || userData.username.length > 39) {
    throw new Error('Username must be between 1 and 39 characters');
  }
  
  if (typeof userData.email !== 'string' || !userData.email.includes('@')) {
    throw new Error('Email must be a valid email address');
  }
  
  if (typeof userData.name !== 'string' || userData.name.length === 0) {
    throw new Error('Name must be a non-empty string');
  }
  
  if (typeof userData.avatarUrl !== 'string' || !userData.avatarUrl.startsWith('https://')) {
    throw new Error('Avatar URL must be a valid HTTPS URL');
  }
  
  // Validate optional numeric fields
  if (userData.publicRepos !== undefined && (typeof userData.publicRepos !== 'number' || userData.publicRepos < 0)) {
    throw new Error('Public repos count must be a non-negative number');
  }
  
  if (userData.followers !== undefined && (typeof userData.followers !== 'number' || userData.followers < 0)) {
    throw new Error('Followers count must be a non-negative number');
  }
  
  if (userData.following !== undefined && (typeof userData.following !== 'number' || userData.following < 0)) {
    throw new Error('Following count must be a non-negative number');
  }
  
  return true;
};

const validateProfile = (profileData) => {
  const required = ['userId'];
  for (const field of required) {
    if (!profileData[field]) {
      throw new Error(`Missing required field: ${field}`);
    }
  }
  
  // Validate userId
  if (typeof profileData.userId !== 'string' || profileData.userId.length === 0) {
    throw new Error('User ID must be a non-empty string');
  }
  
  // Validate optional string fields
  const stringFields = ['currentRole', 'targetRole', 'experienceLevel', 'careerGoal', 'learningStyle', 'timeCommitment'];
  for (const field of stringFields) {
    if (profileData[field] !== undefined && profileData[field] !== null) {
      if (typeof profileData[field] !== 'string') {
        throw new Error(`${field} must be a string`);
      }
      if (profileData[field].length > 500) {
        throw new Error(`${field} must be less than 500 characters`);
      }
    }
  }
  
  // Validate techStack array
  if (profileData.techStack !== undefined) {
    if (!Array.isArray(profileData.techStack)) {
      throw new Error('techStack must be an array');
    }
    if (profileData.techStack.length > 50) {
      throw new Error('techStack cannot have more than 50 items');
    }
    for (const tech of profileData.techStack) {
      if (typeof tech !== 'string' || tech.length === 0 || tech.length > 100) {
        throw new Error('Each tech stack item must be a non-empty string under 100 characters');
      }
    }
  }
  
  // Validate experience level enum
  if (profileData.experienceLevel !== undefined && profileData.experienceLevel !== null) {
    const validLevels = ['beginner', 'intermediate', 'advanced', 'expert'];
    if (!validLevels.includes(profileData.experienceLevel)) {
      throw new Error(`Experience level must be one of: ${validLevels.join(', ')}`);
    }
  }
  
  // Validate boolean fields
  if (profileData.completedOnboarding !== undefined && typeof profileData.completedOnboarding !== 'boolean') {
    throw new Error('completedOnboarding must be a boolean');
  }
  
  // Validate preferences object
  if (profileData.preferences !== undefined) {
    if (typeof profileData.preferences !== 'object' || profileData.preferences === null) {
      throw new Error('preferences must be an object');
    }
    
    const { theme, notifications, publicProfile } = profileData.preferences;
    
    if (theme !== undefined && !['light', 'dark'].includes(theme)) {
      throw new Error('theme must be either "light" or "dark"');
    }
    
    if (notifications !== undefined && typeof notifications !== 'boolean') {
      throw new Error('notifications preference must be a boolean');
    }
    
    if (publicProfile !== undefined && typeof publicProfile !== 'boolean') {
      throw new Error('publicProfile preference must be a boolean');
    }
  }
  
  return true;
};

// Validate roadmap progress data
const validateProgressUpdate = (roadmapId, completedSteps) => {
  if (typeof roadmapId !== 'string' || roadmapId.length === 0) {
    throw new Error('Roadmap ID must be a non-empty string');
  }
  
  if (roadmapId.length > 100) {
    throw new Error('Roadmap ID must be less than 100 characters');
  }
  
  if (!Array.isArray(completedSteps)) {
    throw new Error('Completed steps must be an array');
  }
  
  if (completedSteps.length > 1000) {
    throw new Error('Cannot have more than 1000 completed steps');
  }
  
  for (const step of completedSteps) {
    if (typeof step !== 'string' || step.length === 0 || step.length > 200) {
      throw new Error('Each completed step must be a non-empty string under 200 characters');
    }
  }
  
  return true;
};

// Database utility functions
const createOrUpdateUser = async (githubData) => {
  try {
    logger.info('🔄 Creating/updating user with GitHub data:', {
      id: githubData.id,
      login: githubData.login,
      email: githubData.email
    });

    const userData = {
      id: githubData.id.toString(),
      githubId: githubData.id.toString(),
      username: githubData.login,
      email: githubData.email || `${githubData.login}@github.local`,
      name: githubData.name || githubData.login,
      avatarUrl: githubData.avatar_url,
      bio: githubData.bio || null,
      location: githubData.location || null,
      company: githubData.company || null,
      blog: githubData.blog || null,
      publicRepos: githubData.public_repos || 0,
      followers: githubData.followers || 0,
      following: githubData.following || 0,
      githubCreatedAt: githubData.created_at,
      githubUpdatedAt: githubData.updated_at,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString()
    };

    logger.info('🔄 Validating user data...');
    validateUser(userData);
    
    logger.info('🔄 Writing to Firestore...');
    const userRef = db.collection('users').doc(userData.id);
    await userRef.set(userData, { merge: true });
    
    logger.info('✅ User created/updated successfully:', userData.username);
    return userData;
  } catch (error) {
    logger.error('❌ Error creating/updating user:', error);
    logger.error('❌ Error details:', {
      message: error.message,
      code: error.code,
      stack: error.stack
    });
    throw error;
  }
};

const getUserById = async (userId) => {
  try {
    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists) {
      return null;
    }
    return userDoc.data();
  } catch (error) {
    logger.error('❌ Error fetching user:', error);
    throw error;
  }
};

const createProfile = async (userId, profileData) => {
  try {
    // Sanitize and prepare profile data
    const profile = {
      userId,
      currentRole: profileData.currentRole ? String(profileData.currentRole).trim() : null,
      targetRole: profileData.targetRole ? String(profileData.targetRole).trim() : null,
      experienceLevel: profileData.experienceLevel ? String(profileData.experienceLevel).trim().toLowerCase() : null,
      techStack: Array.isArray(profileData.techStack) 
        ? profileData.techStack.map(tech => String(tech).trim()).filter(tech => tech.length > 0)
        : [],
      careerGoal: profileData.careerGoal ? String(profileData.careerGoal).trim() : null,
      learningStyle: profileData.learningStyle ? String(profileData.learningStyle).trim() : null,
      timeCommitment: profileData.timeCommitment ? String(profileData.timeCommitment).trim() : null,
      completedOnboarding: true,
      roadmapProgress: {},
      preferences: {
        theme: 'light',
        notifications: true,
        publicProfile: false
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Validate the profile data
    validateProfile(profile);
    
    // Check if profile already exists
    const existingProfile = await getProfile(userId);
    if (existingProfile) {
      throw new Error('Profile already exists for this user');
    }
    
    const profileRef = db.collection('profiles').doc(userId);
    await profileRef.set(profile);
    
    logger.info('✅ Profile created for user:', userId);
    return profile;
  } catch (error) {
    logger.error('❌ Error creating profile:', error);
    throw error;
  }
};

const getProfile = async (userId) => {
  try {
    const profileDoc = await db.collection('profiles').doc(userId).get();
    if (!profileDoc.exists) {
      return null;
    }
    return profileDoc.data();
  } catch (error) {
    logger.error('❌ Error fetching profile:', error);
    throw error;
  }
};

const updateProfile = async (userId, updates) => {
  try {
    // Check if profile exists
    const existingProfile = await getProfile(userId);
    if (!existingProfile) {
      throw new Error('Profile not found for this user');
    }
    
    // Sanitize and validate update data
    const sanitizedUpdates = {};
    
    // Only allow specific fields to be updated
    const allowedFields = [
      'currentRole', 'targetRole', 'experienceLevel', 'techStack', 
      'careerGoal', 'learningStyle', 'timeCommitment', 'preferences'
    ];
    
    for (const [key, value] of Object.entries(updates)) {
      if (!allowedFields.includes(key)) {
        logger.warn(`Ignoring invalid field in profile update: ${key}`);
        continue;
      }
      
      if (value !== null && value !== undefined) {
        if (key === 'techStack') {
          sanitizedUpdates[key] = Array.isArray(value) 
            ? value.map(tech => String(tech).trim()).filter(tech => tech.length > 0)
            : [];
        } else if (key === 'preferences') {
          sanitizedUpdates[key] = {
            ...existingProfile.preferences,
            ...value
          };
        } else if (typeof value === 'string') {
          sanitizedUpdates[key] = String(value).trim();
        } else {
          sanitizedUpdates[key] = value;
        }
      } else {
        sanitizedUpdates[key] = null;
      }
    }
    
    // Create a temporary profile object for validation
    const tempProfile = {
      ...existingProfile,
      ...sanitizedUpdates,
      updatedAt: new Date().toISOString()
    };
    
    // Validate the updated profile
    validateProfile(tempProfile);
    
    const updateData = {
      ...sanitizedUpdates,
      updatedAt: new Date().toISOString()
    };
    
    const profileRef = db.collection('profiles').doc(userId);
    await profileRef.update(updateData);
    
    logger.info('✅ Profile updated for user:', userId);
    return updateData;
  } catch (error) {
    logger.error('❌ Error updating profile:', error);
    throw error;
  }
};

const updateProgress = async (userId, roadmapId, completedSteps) => {
  try {
    // Validate input data
    validateProgressUpdate(roadmapId, completedSteps);
    
    // Sanitize roadmap ID and completed steps
    const sanitizedRoadmapId = String(roadmapId).trim();
    const sanitizedSteps = completedSteps.map(step => String(step).trim()).filter(step => step.length > 0);
    
    // Check if profile exists
    const existingProfile = await getProfile(userId);
    if (!existingProfile) {
      throw new Error('Profile not found for this user');
    }
    
    const progressUpdate = {
      [`roadmapProgress.${sanitizedRoadmapId}`]: {
        completedSteps: sanitizedSteps,
        lastUpdated: new Date().toISOString(),
        progressPercentage: Math.round((sanitizedSteps.length / 10) * 100) // Assuming 10 total steps
      },
      updatedAt: new Date().toISOString()
    };
    
    const profileRef = db.collection('profiles').doc(userId);
    await profileRef.update(progressUpdate);
    
    logger.info('✅ Progress updated for user:', userId, 'roadmap:', sanitizedRoadmapId);
    return progressUpdate;
  } catch (error) {
    logger.error('❌ Error updating progress:', error);
    throw error;
  }
};

const corsHandler = cors({
  origin: ALLOWED_ORIGINS,
  credentials: true
});

// Firebase Hosting forwards only the cookie named __session to functions.
const OAUTH_STATE_COOKIE = '__session';
const OAUTH_STATE_MAX_AGE_SECONDS = 10 * 60;

/**
 * Verify the signed session token on a request and return the user it names.
 * Rejects forged, expired and revoked tokens, and tokens for deleted users.
 */
const authenticate = async (req) => {
  const payload = verifySession(bearerToken(req.headers.authorization));
  const user = await getUserById(payload.sub);
  if (!user) {
    throw new AuthError('Account not found, please sign in again');
  }
  if (user.sessionsRevokedAt) {
    const revokedAt = Math.floor(Date.parse(user.sessionsRevokedAt) / 1000);
    if (Number.isFinite(revokedAt) && payload.iat <= revokedAt) {
      throw new AuthError('Session ended, please sign in again');
    }
  }
  return { userId: payload.sub, login: payload.login, user };
};

/** HTTP status for an error thrown while handling a request. */
const statusFor = (error, fallback = 500) => {
  if (error && typeof error.status === 'number') return error.status;
  return fallback;
};

/** Send an error response without leaking internal messages for 5xx errors. */
const sendError = (res, error, fallback = 500) => {
  const status = statusFor(error, fallback);
  const exposed = error && ['ConfigError', 'GitHubError'].includes(error.name);
  const message = status >= 500 && !exposed ? 'Internal server error' : error.message;
  res.status(status).json({ error: message });
};

/** Wrap an endpoint so it only runs for an authenticated user. */
const withAuth = (handler) => onRequest((req, res) => {
  corsHandler(req, res, async () => {
    let auth;
    try {
      auth = await authenticate(req);
    } catch (error) {
      if (statusFor(error) >= 500) logger.error('Authentication failed', error);
      return sendError(res, error);
    }
    try {
      await handler(req, res, auth);
    } catch (error) {
      logger.error('Request failed', error);
      sendError(res, error);
    }
  });
});

// Profile API endpoints
exports.profilesMe = withAuth(async (req, res, { userId }) => {
  if (req.method === 'GET') {
    const profile = await getProfile(userId);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found' });
    }
    return res.json(profile);
  }
  if (req.method === 'PUT') {
    try {
      const updatedProfile = await updateProfile(userId, req.body || {});
      return res.json({ success: true, profile: updatedProfile });
    } catch (error) {
      const status = error.message.includes('not found') ? 404 : 400;
      return res.status(status).json({ error: error.message });
    }
  }
  return res.status(405).json({ error: 'Method not allowed' });
});

exports.profilesCreate = withAuth(async (req, res, { userId }) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const existingProfile = await getProfile(userId);
  if (existingProfile) {
    return res.status(409).json({ error: 'Profile already exists' });
  }
  try {
    const newProfile = await createProfile(userId, req.body || {});
    return res.status(201).json({ success: true, profile: newProfile });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

exports.profilesProgress = withAuth(async (req, res, { userId }) => {
  if (req.method !== 'PUT') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { roadmapId, completedSteps } = req.body || {};
  if (!roadmapId || !Array.isArray(completedSteps)) {
    return res.status(400).json({
      error: 'roadmapId and completedSteps array are required',
      details: {
        roadmapId: roadmapId ? 'valid' : 'missing',
        completedSteps: Array.isArray(completedSteps) ? 'valid' : 'invalid or missing'
      }
    });
  }
  try {
    const progressUpdate = await updateProgress(userId, roadmapId, completedSteps);
    return res.json({ success: true, progress: progressUpdate });
  } catch (error) {
    const status = error.message.includes('not found') ? 404 : 400;
    return res.status(status).json({ error: error.message, type: 'validation_error' });
  }
});

// Public profile endpoint (GET /api/public-profiles/<username>). No sign-in
// needed. Answers 404 unless the owner turned on preferences.publicProfile,
// and returns only the allow-listed fields in functions/lib/public-profile.js.
exports.publicProfile = onRequest((req, res) => {
  corsHandler(req, res, async () => {
    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Method not allowed' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const username = usernameFromPath(req.path);
    if (!username) {
      return res.status(400).json({ error: 'Invalid username' });
    }
    try {
      const snapshot = await db.collection('users').where('username', '==', username).limit(5).get();
      // A renamed GitHub login can leave an older account with the same name;
      // prefer the account that signed in most recently.
      const users = snapshot.docs
        .map((doc) => doc.data())
        .sort((a, b) => String(b.lastLoginAt || '').localeCompare(String(a.lastLoginAt || '')));
      const user = users[0];
      const profile = user ? await getProfile(String(user.id)) : null;
      const view = toPublicProfile(user, profile);
      if (!view) {
        return res.status(404).json({ error: 'Profile not found or not public' });
      }
      return res.json(view);
    } catch (error) {
      logger.error('Public profile lookup failed', error);
      return sendError(res, error);
    }
  });
});

// Analysis endpoints. Everything is computed from public GitHub data, the
// user's profile and the text they send; see functions/lib/analysis.js for the
// method. Clients cannot choose whose GitHub account is analysed.

/** GitHub snapshot for the signed-in user, or null with a reason. */
const githubSnapshotFor = async (user) => {
  try {
    return { snapshot: await publicGitHubSnapshot(user.username), githubError: null };
  } catch (error) {
    logger.warn('GitHub snapshot unavailable', { userId: user.id, reason: error.message });
    return { snapshot: null, githubError: error.message };
  }
};

const targetRoleFor = (req, profile) => {
  const fromBody = req.body && typeof req.body.targetRole === 'string' ? req.body.targetRole : '';
  return (profile && profile.targetRole) || fromBody || 'fullstack-developer';
};

exports.mcpGithubAnalysis = withAuth(async (req, res, { user }) => {
  const snapshot = await publicGitHubSnapshot(user.username);
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.json({
    success: true,
    data: {
      username: snapshot.username,
      fetchedAt: snapshot.fetchedAt,
      repositories: snapshot.repositories.slice(0, 20),
      analysis: snapshot.analysis
    }
  });
});

const skillGapHandler = async (req, res, { userId, user }) => {
  const profile = await getProfile(userId);
  const { snapshot, githubError } = await githubSnapshotFor(user);
  const gap = skillGap({
    targetRole: targetRoleFor(req, profile),
    analysis: snapshot ? snapshot.analysis : null,
    declaredSkills: (profile && profile.techStack) || []
  });
  return res.json({
    success: true,
    data: {
      ...gap,
      github: snapshot ? { username: snapshot.username, fetchedAt: snapshot.fetchedAt, repositories: snapshot.analysis.totalRepos } : null,
      githubError,
      analysisDate: new Date().toISOString()
    }
  });
};

exports.mcpSkillsAnalysis = withAuth(skillGapHandler);
exports.mcpSkillGapAnalysis = withAuth(skillGapHandler);

exports.mcpLearningRoadmap = withAuth(async (req, res, { userId, user }) => {
  const profile = await getProfile(userId);
  const { snapshot, githubError } = await githubSnapshotFor(user);
  const targetRole = targetRoleFor(req, profile);
  const gap = skillGap({
    targetRole,
    analysis: snapshot ? snapshot.analysis : null,
    declaredSkills: (profile && profile.techStack) || []
  });
  const roadmapId = `${(profile && profile.targetRole) || targetRole}-roadmap`;
  const progress = profile && profile.roadmapProgress && profile.roadmapProgress[roadmapId];
  return res.json({
    success: true,
    data: {
      ...learningRoadmap({
        gap,
        timeCommitment: profile && profile.timeCommitment,
        completedSteps: (progress && progress.completedSteps) || []
      }),
      roadmapId,
      githubError
    }
  });
});

exports.mcpResumeAnalysis = withAuth(async (req, res, { userId }) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const text = req.body && typeof req.body.resumeContent === 'string' ? req.body.resumeContent : '';
  if (text.trim().length < 50) {
    return res.status(400).json({ error: 'Paste at least a few lines of résumé text (plain text, 50 characters or more).' });
  }
  if (text.length > 50000) {
    return res.status(413).json({ error: 'Résumé text is too long (limit 50,000 characters).' });
  }
  const profile = await getProfile(userId);
  const result = scoreResume({ text, targetRole: targetRoleFor(req, profile) });
  return res.json({ success: true, data: result });
});

// GitHub OAuth redirect. Sets a short-lived state cookie so the callback can
// reject responses it did not ask for (login CSRF). `return_to` names the app
// origin that started sign-in (e.g. the Vercel site); it is kept only when it
// is in ALLOWED_ORIGINS, so the callback can send the user back there.
exports.githubAuth = onRequest((req, res) => {
  corsHandler(req, res, () => {
    const state = createOAuthState();
    const returnOrigin = allowedReturnOrigin(req.query.return_to, ALLOWED_ORIGINS);
    const redirectUri = `${API_BASE_URL}/api/auth/github/callback`;
    const params = new URLSearchParams({
      client_id: GITHUB_CLIENT_ID,
      redirect_uri: redirectUri,
      scope: 'read:user user:email',
      state,
      allow_signup: 'true',
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Set-Cookie', `${OAUTH_STATE_COOKIE}=${packOAuthCookie(state, returnOrigin)}; Max-Age=${OAUTH_STATE_MAX_AGE_SECONDS}; Path=/api/auth/github; HttpOnly; Secure; SameSite=Lax`);
    res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
  });
});

// GitHub OAuth callback. Checks `state`, exchanges the code, stores the
// GitHub profile, discards the GitHub access token and hands the browser a
// signed session token in the URL fragment (never sent to servers or logs).
exports.githubCallback = onRequest((req, res) => {
  corsHandler(req, res, async () => {
    const { code, error, state } = req.query;
    const cookie = unpackOAuthCookie(readCookie(req.headers.cookie, OAUTH_STATE_COOKIE));
    // Send the user back to the site they signed in from, if it is allowed.
    const frontendUrl = allowedReturnOrigin(cookie.returnOrigin, ALLOWED_ORIGINS) || FRONTEND_URL;
    const fail = (reason) => res.redirect(`${frontendUrl}/auth/callback?error=${encodeURIComponent(reason)}`);

    res.setHeader('Cache-Control', 'no-store');
    // The state cookie is single use.
    res.setHeader('Set-Cookie', `${OAUTH_STATE_COOKIE}=; Max-Age=0; Path=/api/auth/github; HttpOnly; Secure; SameSite=Lax`);

    if (error || !code) {
      logger.warn('GitHub OAuth returned no code', { error: error || 'no_code' });
      return fail(error === 'access_denied' ? 'access_denied' : 'authentication_failed');
    }

    const expectedState = cookie.state;
    if (!expectedState || typeof state !== 'string' || !safeEqual(expectedState, state)) {
      logger.warn('GitHub OAuth state mismatch');
      return fail('state_mismatch');
    }

    try {
      const clientSecret = process.env.GITHUB_CLIENT_SECRET; // set in functions/.env, never in source
      if (!clientSecret) {
        logger.error('GITHUB_CLIENT_SECRET is not configured');
        return fail('server_error');
      }

      const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: GITHUB_CLIENT_ID,
          client_secret: clientSecret,
          code: String(code),
          redirect_uri: `${API_BASE_URL}/api/auth/github/callback`,
        })
      });

      const tokenData = await tokenResponse.json();
      if (tokenData.error || !tokenData.access_token) {
        logger.error('GitHub token exchange failed', { error: tokenData.error });
        return fail('authentication_failed');
      }

      const userResponse = await fetch('https://api.github.com/user', {
        headers: {
          'Authorization': `Bearer ${tokenData.access_token}`,
          'Accept': 'application/vnd.github+json',
          'User-Agent': 'SkillBridge'
        }
      });
      const userData = await userResponse.json();
      if (!userResponse.ok || !userData.id) {
        logger.error('Failed to read the GitHub user', { status: userResponse.status });
        return fail('authentication_failed');
      }

      try {
        await createOrUpdateUser(userData);
      } catch (dbError) {
        logger.error('Failed to store the user', dbError);
        return fail('server_error');
      }

      // Older versions stored the GitHub access token; remove any copy.
      await db.collection('user_tokens').doc(String(userData.id)).delete().catch(() => {});

      const sessionToken = signSession({ userId: userData.id, login: userData.login });
      logger.info('GitHub sign-in succeeded', { userId: String(userData.id) });
      return res.redirect(`${frontendUrl}/auth/callback#token=${encodeURIComponent(sessionToken)}`);
    } catch (err) {
      logger.error('GitHub OAuth callback error', err);
      return fail('server_error');
    }
  });
});

// Data export endpoint
exports.exportUserData = withAuth(async (req, res, { userId, user }) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const profile = await getProfile(userId);
  const exportData = {
    exportInfo: {
      exportDate: new Date().toISOString(),
      exportVersion: '1.1',
      userId: userId
    },
    userData: {
      ...user,
      id: undefined,
      githubId: undefined
    },
    profileData: profile ? { ...profile, userId: undefined } : null,
    metadata: {
      totalDataPoints: Object.keys(user).length + (profile ? Object.keys(profile).length : 0),
      dataCategories: ['user_info', 'profile_settings', 'learning_progress']
    }
  };
  logger.info('Data export generated', { userId });
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Disposition', `attachment; filename="skillbridge-data-${userId}-${Date.now()}.json"`);
  return res.json(exportData);
});

// Account deletion endpoint
exports.deleteAccount = withAuth(async (req, res, { userId, user }) => {
  if (req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { confirmDeletion } = req.body || {};
  if (confirmDeletion !== 'DELETE_MY_ACCOUNT') {
    return res.status(400).json({
      error: 'Account deletion requires explicit confirmation',
      requiredConfirmation: 'DELETE_MY_ACCOUNT'
    });
  }

  await db.collection('deletion_logs').doc(userId).set({
    userId,
    username: user.username,
    deletionDate: new Date().toISOString(),
    deletionReason: 'user_requested',
    dataRetentionPeriod: '30_days'
  });

  const batch = db.batch();
  batch.delete(db.collection('profiles').doc(userId));
  batch.delete(db.collection('user_tokens').doc(userId));
  batch.delete(db.collection('users').doc(userId));
  await batch.commit();

  logger.info('Account deleted', { userId });
  return res.json({
    success: true,
    message: 'Account deleted successfully',
    deletionDate: new Date().toISOString(),
    note: 'Your profile and account data have been removed'
  });
});

// Logout endpoint. Revokes every session token issued before now.
exports.logout = onRequest((req, res) => {
  corsHandler(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }
    try {
      const { userId } = await authenticate(req);
      const now = new Date().toISOString();
      await db.collection('users').doc(userId).update({
        sessionsRevokedAt: now,
        lastLogoutAt: now,
        updatedAt: now
      });
      logger.info('User logged out', { userId });
    } catch (error) {
      // An invalid or expired token is already logged out.
      logger.warn('Logout without a valid session', { reason: error.message });
    }
    return res.json({ success: true, message: 'Logged out successfully' });
  });
});

// Health check endpoint
exports.health = onRequest((req, res) => {
  corsHandler(req, res, async () => {
    try {
      // Test Firestore connectivity and write operation
      const testData = {
        timestamp: new Date().toISOString(),
        test: 'health-check'
      };
      
      await db.collection('health').doc('test').set(testData);
      const testDoc = await db.collection('health').doc('test').get();
      
      res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(), 
        service: 'skillbridge-firebase-api', 
        version: '1.0.0',
        firestore: 'connected',
        writeTest: 'success',
        readTest: testDoc.exists ? 'success' : 'failed'
      });
    } catch (error) {
      logger.error('Health check failed:', error);
      res.status(500).json({ 
        status: 'error', 
        timestamp: new Date().toISOString(), 
        service: 'skillbridge-firebase-api', 
        version: '1.0.0',
        firestore: 'disconnected',
        error: error.message
      });
    }
  });
});

// Current user endpoint (/api): the signed-in user's account and profile.
exports.api = withAuth(async (req, res, { userId, user }) => {
  const profile = await getProfile(userId);
  const { sessionsRevokedAt, ...publicUser } = user;
  return res.json({
    ...publicUser,
    profile: profile,
    hasCompletedOnboarding: profile ? profile.completedOnboarding : false
  });
});
