interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

interface McpToolExport {
  tools: McpToolDefinition[];
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Tides MCP — NOAA Tides and Currents data
 *
 * Tools:
 * - get_predictions: Tide predictions (hi/lo) for a station and date range
 * - get_water_levels: Latest observed water level for a station
 * - list_stations: List all NOAA tide prediction stations
 */


const BASE = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const STATIONS_URL = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions';

const tools: McpToolExport['tools'] = [
  {
    name: 'get_predictions',
    description:
      'Get hi/lo tide predictions for a NOAA station over a date range. Dates must be formatted YYYYMMDD.',
    inputSchema: {
      type: 'object',
      properties: {
        station_id: {
          type: 'string',
          description: 'NOAA station ID (e.g. "9414290" for San Francisco)',
        },
        begin_date: {
          type: 'string',
          description: 'Start date in YYYYMMDD format (e.g. "20240101")',
        },
        end_date: {
          type: 'string',
          description: 'End date in YYYYMMDD format (e.g. "20240107")',
        },
      },
      required: ['station_id', 'begin_date', 'end_date'],
    },
  },
  {
    name: 'get_water_levels',
    description: 'Get the latest observed water level for a NOAA station.',
    inputSchema: {
      type: 'object',
      properties: {
        station_id: {
          type: 'string',
          description: 'NOAA station ID (e.g. "9414290" for San Francisco)',
        },
      },
      required: ['station_id'],
    },
  },
  {
    name: 'list_stations',
    description: 'List all NOAA tide prediction stations with their IDs and names.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

interface NoaaStation {
  id: string;
  name: string;
  state?: string;
  lat?: number;
  lng?: number;
}

interface NoaaStationsResponse {
  stations: NoaaStation[];
}

interface NoaaPrediction {
  t: string;
  v: string;
  type: string;
}

interface NoaaPredictionsResponse {
  predictions?: NoaaPrediction[];
  error?: { message: string };
}

interface NoaaWaterLevelDatum {
  t: string;
  v: string;
  s: string;
  f: string;
  q: string;
}

interface NoaaWaterLevelResponse {
  data?: NoaaWaterLevelDatum[];
  error?: { message: string };
}

async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'get_predictions': {
      const stationId = args.station_id as string;
      const beginDate = args.begin_date as string;
      const endDate = args.end_date as string;

      const params = new URLSearchParams({
        station: stationId,
        product: 'predictions',
        datum: 'MLLW',
        units: 'english',
        time_zone: 'lst_ldt',
        interval: 'hilo',
        format: 'json',
        begin_date: beginDate,
        end_date: endDate,
      });

      const res = await fetch(`${BASE}?${params}`);
      if (!res.ok) throw new Error(`NOAA tides error: ${res.status}`);

      const data = (await res.json()) as NoaaPredictionsResponse;
      if (data.error) throw new Error(`NOAA tides error: ${data.error.message}`);

      return {
        station_id: stationId,
        begin_date: beginDate,
        end_date: endDate,
        datum: 'MLLW',
        units: 'feet',
        count: data.predictions?.length ?? 0,
        predictions: data.predictions ?? [],
      };
    }

    case 'get_water_levels': {
      const stationId = args.station_id as string;

      const params = new URLSearchParams({
        station: stationId,
        product: 'water_level',
        datum: 'MLLW',
        units: 'english',
        time_zone: 'lst_ldt',
        format: 'json',
        date: 'latest',
      });

      const res = await fetch(`${BASE}?${params}`);
      if (!res.ok) throw new Error(`NOAA water level error: ${res.status}`);

      const data = (await res.json()) as NoaaWaterLevelResponse;
      if (data.error) throw new Error(`NOAA water level error: ${data.error.message}`);

      const latest = data.data?.[0] ?? null;

      return {
        station_id: stationId,
        datum: 'MLLW',
        units: 'feet',
        latest: latest
          ? {
              time: latest.t,
              value_ft: parseFloat(latest.v),
              sigma: latest.s,
              quality: latest.q,
            }
          : null,
      };
    }

    case 'list_stations': {
      const res = await fetch(STATIONS_URL);
      if (!res.ok) throw new Error(`NOAA stations error: ${res.status}`);

      const data = (await res.json()) as NoaaStationsResponse;

      return {
        count: data.stations.length,
        stations: data.stations.map((s) => ({
          id: s.id,
          name: s.name,
          state: s.state ?? null,
          lat: s.lat ?? null,
          lng: s.lng ?? null,
        })),
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export default { tools, callTool } satisfies McpToolExport;
