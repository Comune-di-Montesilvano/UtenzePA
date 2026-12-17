import { IsString, MaxLength } from 'class-validator';

// Uno o più indirizzi separati da virgola (controllati da parseRecipientList nel service).
export class AddRecipientDto {
  @IsString({ message: 'Indirizzi email non validi' })
  @MaxLength(5000, { message: 'Elenco di indirizzi troppo lungo' })
  email: string;
}
