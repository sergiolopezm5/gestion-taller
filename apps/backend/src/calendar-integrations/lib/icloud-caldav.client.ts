import { BadRequestException, Injectable } from '@nestjs/common';

export type RemoteCalendar = {
  href: string;
  displayName: string;
  color?: string | null;
  syncToken?: string | null;
};

type CaldavCredentials = {
  username: string;
  password: string;
};

const ICLOUD_CALDAV_URL = 'https://caldav.icloud.com';

@Injectable()
export class IcloudCaldavClient {
  async discoverCalendars(
    credentials: CaldavCredentials,
  ): Promise<RemoteCalendar[]> {
    const principal = await this.currentUserPrincipal(credentials);
    const calendarHome = await this.calendarHome(credentials, principal);
    const response = await this.request(credentials, calendarHome, {
      method: 'PROPFIND',
      headers: { Depth: '1' },
      body: `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:ICAL="http://apple.com/ns/ical/">
  <D:prop>
    <D:displayname />
    <D:resourcetype />
    <D:sync-token />
    <ICAL:calendar-color />
  </D:prop>
</D:propfind>`,
    });

    return this.responseBlocks(response)
      .map((block): RemoteCalendar | null => {
        const href = this.text(block, 'href');
        if (!href || !this.hasCalendarResource(block)) return null;
        return {
          href: this.absoluteUrl(href),
          displayName: this.text(block, 'displayname') || 'Calendario iCloud',
          color: this.text(block, 'calendar-color'),
          syncToken: this.text(block, 'sync-token'),
        };
      })
      .filter((calendar): calendar is RemoteCalendar => Boolean(calendar));
  }

  /** Calendarios en bruto (iCalendar) con eventos en el rango, para importarlos. */
  async fetchRawCalendarData(
    credentials: CaldavCredentials,
    calendarHref: string,
    from: Date,
    to: Date,
  ): Promise<string[]> {
    const response = await this.request(credentials, calendarHref, {
      method: 'REPORT',
      headers: { Depth: '1' },
      body: `<?xml version="1.0" encoding="utf-8" ?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <D:getetag />
    <C:calendar-data />
  </D:prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT">
        <C:time-range start="${this.caldavDate(from)}" end="${this.caldavDate(to)}" />
      </C:comp-filter>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>`,
    });
    return this.responseBlocks(response)
      .map((block) => this.calendarData(block))
      .filter((data): data is string => Boolean(data));
  }

  /** Contenido de <calendar-data>, venga escapado o en CDATA. */
  private calendarData(block: string) {
    const raw = block.match(
      /<[^:>\s]*:?calendar-data(?:\s[^>]*)?>([\s\S]*?)<\/[^:>\s]*:?calendar-data>/i,
    )?.[1];
    if (!raw) return null;
    const trimmed = raw.trim();
    const cdata = trimmed.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
    const text = cdata ? cdata[1] : this.decodeXml(trimmed);
    return text.includes('BEGIN:VCALENDAR') ? text : null;
  }

  private async currentUserPrincipal(credentials: CaldavCredentials) {
    const response = await this.request(credentials, ICLOUD_CALDAV_URL, {
      method: 'PROPFIND',
      headers: { Depth: '0' },
      body: `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:">
  <D:prop><D:current-user-principal /></D:prop>
</D:propfind>`,
    });
    const principal = this.text(response, 'current-user-principal');
    if (!principal)
      throw new BadRequestException('No se pudo descubrir el usuario iCloud');
    return this.absoluteUrl(principal);
  }

  private async calendarHome(
    credentials: CaldavCredentials,
    principalUrl: string,
  ) {
    const response = await this.request(credentials, principalUrl, {
      method: 'PROPFIND',
      headers: { Depth: '0' },
      body: `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop><C:calendar-home-set /></D:prop>
</D:propfind>`,
    });
    const home = this.text(response, 'calendar-home-set');
    if (!home)
      throw new BadRequestException('No se pudo descubrir calendarios iCloud');
    return this.absoluteUrl(home);
  }

  private async request(
    credentials: CaldavCredentials,
    url: string,
    init: { method: string; headers?: Record<string, string>; body?: string },
  ) {
    const response = await fetch(this.absoluteUrl(url), {
      method: init.method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64')}`,
        'Content-Type': 'application/xml; charset=utf-8',
        ...init.headers,
      },
      body: init.body,
    });

    const text = await response.text();
    if (!response.ok && response.status !== 207) {
      throw new BadRequestException(
        response.status === 401 || response.status === 403
          ? 'Credenciales iCloud no válidas'
          : `iCloud CalDAV respondió ${response.status}`,
      );
    }
    return text;
  }

  private responseBlocks(xml: string) {
    return xml.match(/<[^:>]*:?response[\s\S]*?<\/[^:>]*:?response>/g) ?? [];
  }

  private hasCalendarResource(block: string) {
    return /<[^:>]*:?calendar\s*\/?>/i.test(block);
  }

  private text(xml: string, localName: string) {
    const escaped = localName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const direct = xml.match(
      new RegExp(
        `<[^:>]*:?${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/[^:>]*:?${escaped}>`,
        'i',
      ),
    )?.[1];
    if (!direct) return null;
    const href = direct.match(
      /<[^:>]*:?href(?:\s[^>]*)?>([\s\S]*?)<\/[^:>]*:?href>/i,
    )?.[1];
    return (
      this.decodeXml((href ?? direct).replace(/<[^>]+>/g, '').trim()) || null
    );
  }

  private decodeXml(value: string) {
    return value
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  private absoluteUrl(value: string) {
    return new URL(value, ICLOUD_CALDAV_URL).toString();
  }

  private caldavDate(date: Date) {
    return date
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  }
}
