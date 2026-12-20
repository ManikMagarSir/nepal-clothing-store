export interface Env {
  DATABASE_URL: string;
  JWT_SECRET: string;
  /** Directory on disk where uploaded product images are stored. */
  UPLOAD_DIR: string;
  /** Public URL prefix used to build image URLs (e.g. "/uploads" behind nginx). */
  PUBLIC_MEDIA_BASE_URL: string;
  ALLOWED_ORIGINS?: string;
  ENVIRONMENT?: string;
  PORT?: string;

  ESEWA_MERCHANT_CODE?: string;
  ESEWA_SECRET_KEY?: string;
  ESEWA_BASE_URL?: string;
  ESEWA_RETURN_URL?: string;

  KHALTI_SECRET_KEY?: string;
  KHALTI_BASE_URL?: string;
  KHALTI_RETURN_URL?: string;
  KHALTI_WEBSITE_URL?: string;
}

export interface PaymentConfig {
  esewa?: {
    merchantCode: string;
    secretKey: string;
    baseUrl: string;
    returnUrl: string;
  };
  khalti?: {
    secretKey: string;
    baseUrl: string;
    returnUrl: string;
    websiteUrl: string;
  };
}

export function parsePaymentConfig(env: Env): PaymentConfig {
  const config: PaymentConfig = {};
  if (env.ESEWA_MERCHANT_CODE && env.ESEWA_SECRET_KEY && env.ESEWA_RETURN_URL) {
    config.esewa = {
      merchantCode: env.ESEWA_MERCHANT_CODE,
      secretKey: env.ESEWA_SECRET_KEY,
      baseUrl: (env.ESEWA_BASE_URL ?? 'https://rc-epay.esewa.com.np').replace(/\/$/, ''),
      returnUrl: env.ESEWA_RETURN_URL,
    };
  }
  if (env.KHALTI_SECRET_KEY && env.KHALTI_RETURN_URL && env.KHALTI_WEBSITE_URL) {
    config.khalti = {
      secretKey: env.KHALTI_SECRET_KEY,
      baseUrl: (env.KHALTI_BASE_URL ?? 'https://dev.khalti.com').replace(/\/$/, ''),
      returnUrl: env.KHALTI_RETURN_URL,
      websiteUrl: env.KHALTI_WEBSITE_URL,
    };
  }
  return config;
}

export function parseAllowedOrigins(env: Pick<Env, 'ALLOWED_ORIGINS'>): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const databaseUrl = source.DATABASE_URL?.trim();
  const jwtSecret = source.JWT_SECRET?.trim();
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  if (!jwtSecret || jwtSecret.length < 16) {
    throw new Error('JWT_SECRET is required and must be at least 16 characters');
  }
  const uploadDir = source.UPLOAD_DIR?.trim() || './data/uploads';
  return {
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    UPLOAD_DIR: uploadDir,
    PUBLIC_MEDIA_BASE_URL: source.PUBLIC_MEDIA_BASE_URL?.trim() || '/uploads',
    ALLOWED_ORIGINS: source.ALLOWED_ORIGINS,
    ENVIRONMENT: source.ENVIRONMENT ?? 'production',
    PORT: source.PORT,
    ESEWA_MERCHANT_CODE: source.ESEWA_MERCHANT_CODE,
    ESEWA_SECRET_KEY: source.ESEWA_SECRET_KEY,
    ESEWA_BASE_URL: source.ESEWA_BASE_URL,
    ESEWA_RETURN_URL: source.ESEWA_RETURN_URL,
    KHALTI_SECRET_KEY: source.KHALTI_SECRET_KEY,
    KHALTI_BASE_URL: source.KHALTI_BASE_URL,
    KHALTI_RETURN_URL: source.KHALTI_RETURN_URL,
    KHALTI_WEBSITE_URL: source.KHALTI_WEBSITE_URL,
  };
}
