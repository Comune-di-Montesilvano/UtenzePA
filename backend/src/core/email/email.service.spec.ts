const sendMail = jest.fn().mockResolvedValue({ messageId: 'id-1' });
const createTransport = jest.fn(() => ({ sendMail }));
jest.mock('nodemailer', () => ({ createTransport }));

describe('EMailerService', () => {
  let service: import('./email.service').EMailerService;

  beforeAll(() => {
    process.env.USERNAME_EMAIL = 'utenzepa@example.it';
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { EMailerService } = require('./email.service');
      service = new EMailerService();
    });
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  beforeEach(() => sendMail.mockClear());

  it('bcc passed to the transporter as array', async () => {
    const ok = await service.sendMail('utenzepa@example.it', 'S', 'T', '<p>T</p>', 'UtenzePA', [
      'a@example.it',
      'b@example.it',
    ]);
    expect(ok).toBe(true);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'utenzepa@example.it', bcc: ['a@example.it', 'b@example.it'] }),
    );
  });

  it('without bcc the call is unchanged', async () => {
    await service.sendMail('x@example.it', 'S', 'T');
    expect(sendMail).toHaveBeenCalledWith({
      from: 'UtenzePA <utenzepa@example.it>',
      to: 'x@example.it',
      subject: 'S',
      text: 'T',
      html: undefined,
    });
  });

  it('senderAddress = USERNAME_EMAIL', () => {
    expect(service.senderAddress).toBe('utenzepa@example.it');
  });
});
