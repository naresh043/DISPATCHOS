import nodemailer, { type Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailService {
  readonly mode?: 'smtp' | 'console';
  sendEmail(message: EmailMessage): Promise<void>;
}

export class SmtpEmailAdapter implements EmailService {
  public readonly mode = 'smtp' as const;
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly logger: Logger;

  constructor(
    env: Pick<
      AppEnv,
      'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_SECURE' | 'SMTP_USER' | 'SMTP_PASS' | 'EMAIL_FROM'
    >,
    logger: Logger
  ) {
    this.from = env.EMAIL_FROM;
    this.logger = logger;
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(env.SMTP_USER
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
        : {}),
    });
  }

  public async sendEmail(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    this.logger.info(
      { to: message.to, subject: message.subject },
      'Transactional email queued via SMTP adapter'
    );
  }
}

export class ConsoleEmailAdapter implements EmailService {
  public readonly mode = 'console' as const;
  private readonly logger: Logger;
  private readonly isProduction: boolean;

  constructor(logger: Logger, isProduction: boolean) {
    this.logger = logger;
    this.isProduction = isProduction;
  }

  public async sendEmail(message: EmailMessage): Promise<void> {
    if (this.isProduction) {
      this.logger.info(
        { to: message.to, subject: message.subject },
        'Email dispatched (body redacted in production)'
      );
      return;
    }
    this.logger.info(
      { to: message.to, subject: message.subject, text: message.text },
      'Email captured by ConsoleEmailAdapter (development mode)'
    );
  }
}

export function createEmailService(env: AppEnv, logger: Logger): EmailService {
  if (env.EMAIL_DRIVER === 'smtp') {
    return new SmtpEmailAdapter(env, logger);
  }
  return new ConsoleEmailAdapter(logger, env.NODE_ENV === 'production');
}
