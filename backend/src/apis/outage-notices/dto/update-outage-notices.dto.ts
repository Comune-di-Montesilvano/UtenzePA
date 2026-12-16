import { IsBoolean } from 'class-validator';

export class UpdateOutageNoticesDto {
  @IsBoolean({ message: 'Il campo enabled deve essere booleano' })
  enabled: boolean;
}
