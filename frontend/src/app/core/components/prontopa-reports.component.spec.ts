import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {AuthService} from '../../services/auth.service';
import {OpenReportsState, ProntopaReportsComponent, ProntopaReportsService} from './prontopa-reports.component';

describe('ProntopaReportsService', () => {
  let http: HttpTestingController;
  let result: OpenReportsState | null | undefined;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), {provide: AuthService, useValue: {getToken: () => 't'}}],
    });
    http = TestBed.inject(HttpTestingController);
    result = undefined;
    TestBed.inject(ProntopaReportsService).openReports('asset', 12).subscribe(r => (result = r));
  });

  const request = () => http.expectOne(r => r.url.endsWith('/prontopa/open-reports/asset/12'));

  it('collegamento spento: nessun tab', () => {
    request().flush({configured: false, reports: null});
    expect(result).toBeNull();
  });

  it('passa il conteggio per tipologia', () => {
    const reports = {open: 2, url: 'https://x', types: [{name: 'Verde', open: 2}]};
    request().flush({configured: true, reports});
    expect(result).toEqual({reports});
  });

  it('errore: dato non disponibile, mai zero', () => {
    request().flush('', {status: 500, statusText: 'Errore'});
    expect(result).toEqual({reports: null});
  });
});

describe('ProntopaReportsComponent', () => {
  const text = (reports: OpenReportsState['reports']): string => {
    const f = TestBed.createComponent(ProntopaReportsComponent);
    f.componentRef.setInput('reports', reports);
    f.detectChanges();
    return (f.nativeElement as HTMLElement).textContent ?? '';
  };

  it('distingue nessuna segnalazione da dato non disponibile', () => {
    expect(text({open: 0, url: null, types: []})).toContain('Nessuna segnalazione aperta');
    expect(text(null)).toContain('ProntoPA non risponde');
  });

  it('mostra tipologie e link', () => {
    const t = text({open: 2, url: 'https://x', types: [{name: 'Verde', open: 2}]});
    expect(t).toContain('Verde');
    expect(t).toContain('Apri in ProntoPA');
  });
});
