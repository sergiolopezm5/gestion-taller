import { HeartbeatDto } from '../dto/heartbeat.dto';
import { buildReportedState } from './reported-state';

const NOW = new Date('2026-11-26T12:00:00Z');
const NOW_S = Math.floor(NOW.getTime() / 1000);
const LIMITS = { maxSeq: 10, maxIat: NOW_S + 300 };

function dto(lastApplied?: { seq: number; iat: number }): HeartbeatDto {
  return { nonce: 'n'.repeat(22), lastApplied } as HeartbeatDto;
}

describe('buildReportedState · máximo (seq, iat)', () => {
  it('sube el máximo con un lastApplied creíble', () => {
    const state = buildReportedState(
      dto({ seq: 8, iat: NOW_S - 60 }),
      NOW,
      { seq: 5, iat: NOW_S - 600 },
      LIMITS,
    );
    expect(state.lastApplied).toEqual({ seq: 8, iat: NOW_S - 60 });
  });

  it('no rebaja el máximo con un latido que retrocede ni sin lastApplied', () => {
    const prev = { seq: 8, iat: NOW_S - 60 };
    expect(
      buildReportedState(dto({ seq: 3, iat: NOW_S - 900 }), NOW, prev, LIMITS)
        .lastApplied,
    ).toEqual(prev);
    expect(buildReportedState(dto(), NOW, prev, LIMITS).lastApplied).toEqual(
      prev,
    );
  });

  // Hallazgo de security (re-revisión): un seq imposible no puede quedarse como referencia.
  it('ignora un seq nunca emitido o un iat en el futuro', () => {
    const prev = { seq: 8, iat: NOW_S - 60 };
    expect(
      buildReportedState(
        dto({ seq: 2 ** 31 - 1, iat: NOW_S }),
        NOW,
        prev,
        LIMITS,
      ).lastApplied,
    ).toEqual(prev);
    expect(
      buildReportedState(dto({ seq: 9, iat: NOW_S + 3600 }), NOW, prev, LIMITS)
        .lastApplied,
    ).toEqual(prev);
  });
});
