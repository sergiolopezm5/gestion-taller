import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

/** 429 del limitador de fluidos: `FluidsErrorsFilter` le añade `Retry-After`. */
export class FluidsRateLimitException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: 'FLUIDS_RATE_LIMITED',
        message:
          'Demasiadas consultas de fluidos en la última hora. Inténtalo más tarde.',
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

interface HttpResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

@Catch(FluidsRateLimitException)
export class FluidsErrorsFilter implements ExceptionFilter {
  catch(exception: FluidsRateLimitException, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<HttpResponse>();
    response.setHeader('Retry-After', String(exception.retryAfterSeconds));
    response.status(HttpStatus.TOO_MANY_REQUESTS).json(exception.getResponse());
  }
}
