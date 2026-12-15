import { Injectable } from '@nestjs/common';
import { fetchText, fluidsUserAgent, readBaseUrl } from '../lib/fetch-json';
import {
  FluidComponent,
  FluidsSourceError,
  IADA_CATEGORIES,
  IADA_CATEGORY_IDS,
  IadaCategory,
  IadaOption,
} from '../lib/fluid-profile.types';
import {
  isIadaId,
  parseIadaOptions,
  parseIadaRecommendation,
} from '../lib/iada-html';

/**
 * Buscador de IADA (turismos y comerciales ligeros, D-451). No busca por matrícula, así que no entra en `FLUIDS_PROVIDERS`:
 * se llega a él por marca -> modelo -> tipo. Responde fragmentos HTML que se reducen a texto.
 * Solo se envían ids que ya salieron de sus propias listas (formato comprobado aquí también).
 */
@Injectable()
export class IadaFluidsProvider {
  private url() {
    return readBaseUrl(process.env.FLUIDS_IADA_URL);
  }

  isConfigured(): boolean {
    return this.url() !== undefined;
  }

  private post(fields: Record<string, string>): Promise<string> {
    const url = this.url();
    if (!url) throw new FluidsSourceError('NOT_CONFIGURED');
    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      Accept: 'text/html, */*',
      'User-Agent': fluidsUserAgent(),
    };
    const referer = process.env.FLUIDS_IADA_REFERER?.trim();
    if (referer) headers.Referer = referer;
    return fetchText(url, {
      method: 'POST',
      headers,
      body: new URLSearchParams({ lang: 'es', ...fields }).toString(),
    });
  }

  private requireId(id: string): string {
    if (!isIadaId(id)) throw new FluidsSourceError('BAD_RESPONSE');
    return id;
  }

  /** La categoría solo se elige aquí: modelos y tipos cuelgan del id de su marca o modelo. */
  async listMakes(category: IadaCategory): Promise<IadaOption[]> {
    if (!IADA_CATEGORIES.includes(category))
      throw new FluidsSourceError('BAD_RESPONSE');
    const html = await this.post({
      action: 'GetMakeList',
      endpoint: 'Makes',
      'params[CategoryID]': IADA_CATEGORY_IDS[category],
    });
    return parseIadaOptions(html, true);
  }

  async listModels(makeId: string): Promise<IadaOption[]> {
    const html = await this.post({
      action: 'GetModelList',
      endpoint: 'Models',
      'params[MakeID]': this.requireId(makeId),
    });
    return parseIadaOptions(html);
  }

  async listTypes(modelId: string): Promise<IadaOption[]> {
    const html = await this.post({
      action: 'GetTypeList',
      endpoint: 'Types',
      'params[ModelID]': this.requireId(modelId),
    });
    return parseIadaOptions(html);
  }

  async getRecommendation(typeId: string): Promise<FluidComponent[]> {
    const html = await this.post({
      action: 'TypeID2Recommendation',
      endpoint: '',
      'params[Type]': this.requireId(typeId),
    });
    return parseIadaRecommendation(html);
  }
}
