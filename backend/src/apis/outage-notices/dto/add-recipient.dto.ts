import { IsEmail, MaxLength } from 'class-validator';

export class AddRecipientDto {
  @IsEmail({}, { message: 'Indirizzo email non valido' })
  @MaxLength(320, { message: 'Indirizzo email troppo lungo' })
  email: string;
}
