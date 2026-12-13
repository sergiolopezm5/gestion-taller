import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

type EncryptedSecret = {
  encryptedPassword: string;
  credentialIv: string;
  credentialAuthTag: string;
};

@Injectable()
export class CredentialCryptoService {
  constructor(private readonly config: ConfigService) {}

  encrypt(plainText: string): EncryptedSecret {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const encrypted = Buffer.concat([
      cipher.update(plainText, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return {
      encryptedPassword: encrypted.toString('base64'),
      credentialIv: iv.toString('base64'),
      credentialAuthTag: authTag.toString('base64'),
    };
  }

  decrypt(secret: EncryptedSecret): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key(),
      Buffer.from(secret.credentialIv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(secret.credentialAuthTag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(secret.encryptedPassword, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  private key() {
    const configured = this.config
      .get<string>('CALENDAR_CREDENTIAL_ENCRYPTION_KEY')
      ?.trim();
    if (configured) {
      const raw = Buffer.from(configured, 'base64');
      if (raw.length === 32) return raw;
      return createHash('sha256').update(configured).digest();
    }

    const fallback =
      this.config.get<string>('JWT_SECRET') ?? 'dev-calendar-credential-key';
    return createHash('sha256').update(fallback).digest();
  }
}
