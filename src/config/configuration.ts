export default () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  database: {
    url: process.env.DATABASE_URL,
    directUrl: process.env.DIRECT_URL,
  },
  frontendOrigins: (process.env.FRONTEND_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '30m',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    cookieSameSite: (process.env.COOKIE_SAMESITE || 'lax') as 'lax' | 'strict' | 'none',
  },
  features: {
    studentRegistrationEnabled: process.env.STUDENT_REGISTRATION_ENABLED === 'true',
    applicationRequiresEligibility: process.env.APPLICATION_REQUIRES_ELIGIBILITY === 'true',
    requirementMinThreshold: parseInt(process.env.REQUIREMENT_MIN_THRESHOLD || '0', 10),
    assistantEnabled: process.env.ASSISTANT_ENABLED === 'true',
  },
  storage: {
    provider: process.env.STORAGE_PROVIDER || 'cloudinary',
    cloudinaryUrl: process.env.CLOUDINARY_URL,
  },
  smtp: {
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || 'noreply@ojtflow.local',
  },
  logLevel: process.env.LOG_LEVEL || 'log',
});
