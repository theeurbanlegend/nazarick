import { ValidationError, ValidationPipe } from '@nestjs/common';
import { validationFailed } from '../errors/app.exception';

function firstLeaf(
  error: ValidationError,
  path: string[] = [],
): { field: string; message: string } {
  const here = [...path, error.property];
  if (error.constraints) {
    const message = Object.values(error.constraints)[0];
    return { field: here.join('.'), message };
  }
  const child = error.children?.[0];
  if (child) return firstLeaf(child, here);
  return { field: here.join('.'), message: `${here.join('.')} is invalid` };
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors: ValidationError[]) => {
      const { field, message } = firstLeaf(errors[0]);
      return validationFailed(field, message);
    },
  });
}
