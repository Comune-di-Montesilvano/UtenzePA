import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { prontopaToken } from './prontopa-config';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

// Collegamento spento = 404, come se la rotta non esistesse.
@Injectable()
export class ProntopaTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = prontopaToken(process.env);
    if (!expected) throw new NotFoundException();

    const header: unknown = context.switchToHttp().getRequest().headers?.authorization;
    const given = typeof header === 'string' ? /^Bearer (\S+)$/i.exec(header)?.[1] : undefined;
    // Confronto sugli hash: tempo costante anche con lunghezze diverse.
    if (!given || !timingSafeEqual(digest(given), digest(expected))) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
