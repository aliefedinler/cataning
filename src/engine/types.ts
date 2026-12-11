/**
 * Core engine types. Everything in GameState is plain JSON: numbers, strings,
 * booleans, null, arrays and plain objects. No Maps, Sets, classes or Dates.
 *
 * Ids are array indexes:
 * - HexId    → index into board.hexes (0..18 on the standard board)
 * - VertexId → index into topology.vertices (0..53)
 * - EdgeId   → index into topology.edges (0..71)
 * - PlayerId → index into players (0..playerCount-1)
 *
 * Internal ids are mechanical names. Display names live in the UI layer so the
 * theme can rename things without touching the rules.
 */

export const RESOURCES = ['timber', 'clay', 'wool', 'grain', 'stone'] as const;
export type Resource = (typeof RESOURCES)[number];
export type ResourceBag = Record<Resource, number>;

export const TERRAINS = ['forest', 'hills', 'pasture', 'fields', 'mountains', 'desert'] as const;
export type Terrain = (typeof TERRAINS)[number];

/** warden = move robber + counts for the army award; pathfinders = 2 free roads;
 *  windfall = take 2 resources from bank; embargo = take one resource from all
 *  opponents; monument = hidden victory point. */
export const DEV_CARDS = ['warden', 'pathfinders', 'windfall', 'embargo', 'monument'] as const;
export type DevCard = (typeof DEV_CARDS)[number];
export type DevBag = Record<DevCard, number>;

export type PlayerId = number;
export type HexId = number;
export type VertexId = number;
export type EdgeId = number;

export type PortKind = Resource | 'any';
export interface Port {
  edgeId: EdgeId;
  kind: PortKind;
}

export interface HexTile {
  /** Axial coordinates (pointy-top). */
  q: number;
  r: number;
  terrain: Terrain;
  /** Dice number token, null for the desert. */
  number: number | null;
}

export interface Board {
  hexes: HexTile[];
  ports: Port[];
}

export type BuildingKind = 'settlement' | 'city';
export interface Building {
  owner: PlayerId;
  kind: BuildingKind;
}

export interface PieceSupply {
  roads: number;
  settlements: number;
  cities: number;
}

export interface PlayerState {
  id: PlayerId;
  resources: ResourceBag;
  /** Dev cards that can be played (bought on an earlier turn). Monuments sit here too. */
  devCards: DevBag;
  /** Dev cards bought this turn. Not playable until the next turn. */
  newDevCards: DevBag;
  /** Dev cards already played (face up). playedDev.warden drives the army award. */
  playedDev: DevBag;
  /** Pieces left in the player's supply. */
  pieces: PieceSupply;
}

export type ReturnPhase = 'preRoll' | 'main';

export type Phase =
  | {
      kind: 'setup';
      /** Snake order, e.g. [2,3,0,1,1,0,3,2]. currentPlayer === order[index]. */
      order: PlayerId[];
      index: number;
      step: 'settlement' | 'road';
      /** The settlement just placed; the setup road must touch it. */
      lastVertex: VertexId | null;
    }
  | { kind: 'preRoll' }
  /** pending[playerId] = cards that player still has to discard (0 = done). */
  | { kind: 'discard'; pending: number[] }
  | { kind: 'moveRobber'; returnTo: ReturnPhase }
  | { kind: 'main' }
  | { kind: 'freeRoads'; remaining: number; returnTo: ReturnPhase }
  | { kind: 'ended'; winner: PlayerId };

export type PhaseKind = Phase['kind'];

export type TradeResponse =
  | { status: 'pending' }
  /** Accepted, from the responder's point of view: the choice they made from each side of the offer. */
  | { status: 'accepted'; give: ResourceBag; get: ResourceBag }
  | { status: 'declined' }
  /** Counter offer, from the responder's point of view: responder gives `give`, gets `get`. */
  | { status: 'countered'; give: ResourceBag; get: ResourceBag };

export interface TradeOffer {
  id: number;
  from: PlayerId;
  /**
   * What the proposer gives: one of these, picked by whoever accepts. Usually a
   * single bag; several for "1 Wool or 1 Grain".
   */
  give: ResourceBag[];
  /**
   * What the proposer wants: one of these, picked by whoever accepts. "Anything
   * but Wool" is one bag per other resource.
   */
  get: ResourceBag[];
  /** Indexed by PlayerId. null for the proposer's own slot. */
  responses: (TradeResponse | null)[];
}

export type RngState = [number, number, number, number];

export interface GameConfig {
  playerCount: 3 | 4;
  layout: 'random' | 'fixed';
  /** Points needed to win. 10 in the standard game. */
  victoryPoints: number;
}

export interface GameState {
  version: 1;
  seed: string;
  config: GameConfig;
  rng: RngState;
  board: Board;
  robberHex: HexId;
  bank: ResourceBag;
  /** Draw pile. Top of the pile is the last element. */
  devDeck: DevCard[];
  players: PlayerState[];
  /** Indexed by VertexId. */
  buildings: (Building | null)[];
  /** Indexed by EdgeId: owner or null. */
  roads: (PlayerId | null)[];
  awards: { road: PlayerId | null; army: PlayerId | null };
  currentPlayer: PlayerId;
  /** 0 during setup, then 1, 2, 3... (one per player turn). */
  turn: number;
  phase: Phase;
  dice: [number, number] | null;
  devPlayedThisTurn: boolean;
  trade: TradeOffer | null;
  nextTradeId: number;
  /** Number of actions applied so far. Useful as a sequence number for netcode. */
  actionCount: number;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export type BagInput = Partial<ResourceBag>;

export type Action =
  | { type: 'BUILD_SETTLEMENT'; playerId: PlayerId; vertexId: VertexId }
  | { type: 'BUILD_ROAD'; playerId: PlayerId; edgeId: EdgeId }
  | { type: 'BUILD_CITY'; playerId: PlayerId; vertexId: VertexId }
  | { type: 'BUY_DEV_CARD'; playerId: PlayerId }
  | { type: 'PLAY_WARDEN'; playerId: PlayerId }
  | { type: 'PLAY_PATHFINDERS'; playerId: PlayerId }
  | { type: 'PLAY_WINDFALL'; playerId: PlayerId; resources: [Resource, Resource] }
  | { type: 'PLAY_EMBARGO'; playerId: PlayerId; resource: Resource }
  | { type: 'ROLL_DICE'; playerId: PlayerId }
  | { type: 'DISCARD'; playerId: PlayerId; resources: BagInput }
  | { type: 'MOVE_ROBBER'; playerId: PlayerId; hexId: HexId; victimId: PlayerId | null }
  | { type: 'MARITIME_TRADE'; playerId: PlayerId; give: Resource; get: Resource }
  /** Each side is one bag, or a list of alternatives (the partner picks one). */
  | { type: 'OFFER_TRADE'; playerId: PlayerId; give: BagInput | BagInput[]; get: BagInput | BagInput[] }
  /**
   * Accepting picks one alternative from each side, from the responder's point of view:
   * `give` from the offer's `get`, `get` from the offer's `give`. Optional where a side has one.
   */
  | { type: 'RESPOND_TRADE'; playerId: PlayerId; tradeId: number; response: 'accept' | 'decline'; give?: BagInput; get?: BagInput }
  | { type: 'COUNTER_TRADE'; playerId: PlayerId; tradeId: number; give: BagInput; get: BagInput }
  | { type: 'CONFIRM_TRADE'; playerId: PlayerId; tradeId: number; partnerId: PlayerId }
  | { type: 'CANCEL_TRADE'; playerId: PlayerId; tradeId: number }
  | { type: 'END_TURN'; playerId: PlayerId };

export type ActionType = Action['type'];
export type ActionOf<T extends ActionType> = Extract<Action, { type: T }>;

/** Moves with too many parameter combinations to list. The caller fills in the details. */
export type ActionTemplate =
  | { type: 'DISCARD'; playerId: PlayerId; count: number }
  | { type: 'OFFER_TRADE'; playerId: PlayerId }
  | { type: 'COUNTER_TRADE'; playerId: PlayerId; tradeId: number };

export interface LegalMoves {
  /** Fully specified actions. Every one of them passes validateAction. */
  actions: Action[];
  /** Parametric moves. Build an Action from one and check it with validateAction. */
  templates: ActionTemplate[];
}

// ---------------------------------------------------------------------------
// Events (what happened, in order). The render layer animates these.
// ---------------------------------------------------------------------------

export interface ProductionGain {
  playerId: PlayerId;
  hexId: HexId;
  resource: Resource;
  amount: number;
}

export type GameEvent =
  | { type: 'GAME_CREATED'; firstPlayer: PlayerId; setupOrder: PlayerId[] }
  | { type: 'SETTLEMENT_BUILT'; playerId: PlayerId; vertexId: VertexId; free: boolean }
  | { type: 'ROAD_BUILT'; playerId: PlayerId; edgeId: EdgeId; free: boolean }
  | { type: 'CITY_BUILT'; playerId: PlayerId; vertexId: VertexId }
  | { type: 'STARTING_RESOURCES'; playerId: PlayerId; gains: ProductionGain[] }
  | { type: 'SETUP_COMPLETE' }
  | { type: 'DICE_ROLLED'; playerId: PlayerId; dice: [number, number]; total: number }
  | { type: 'RESOURCES_PRODUCED'; total: number; gains: ProductionGain[] }
  | { type: 'PRODUCTION_BLOCKED'; hexId: HexId }
  | { type: 'BANK_SHORTAGE'; resource: Resource }
  | { type: 'DISCARD_REQUIRED'; amounts: { playerId: PlayerId; count: number }[] }
  | { type: 'DISCARDED'; playerId: PlayerId; resources: ResourceBag }
  | { type: 'ROBBER_MOVED'; playerId: PlayerId; from: HexId; to: HexId }
  /** resource is null in views of players who aren't the thief or the victim. */
  | { type: 'RESOURCE_STOLEN'; thiefId: PlayerId; victimId: PlayerId; resource: Resource | null }
  /** card is null in views of players other than the buyer. */
  | { type: 'DEV_CARD_BOUGHT'; playerId: PlayerId; card: DevCard | null }
  | { type: 'DEV_CARD_PLAYED'; playerId: PlayerId; card: DevCard }
  | { type: 'WINDFALL_TAKEN'; playerId: PlayerId; resources: ResourceBag }
  | { type: 'EMBARGO_RESOLVED'; playerId: PlayerId; resource: Resource; taken: { from: PlayerId; amount: number }[] }
  | { type: 'MARITIME_TRADED'; playerId: PlayerId; give: Resource; giveCount: number; get: Resource }
  | { type: 'TRADE_OFFERED'; offer: TradeOffer }
  | { type: 'TRADE_RESPONDED'; tradeId: number; playerId: PlayerId; response: TradeResponse }
  | { type: 'TRADE_COMPLETED'; tradeId: number; from: PlayerId; to: PlayerId; gave: ResourceBag; got: ResourceBag }
  | { type: 'TRADE_CANCELLED'; tradeId: number }
  | { type: 'AWARD_CHANGED'; award: 'road' | 'army'; from: PlayerId | null; to: PlayerId | null }
  /** A player drew level with the award holder, who keeps it (ties never take an award). count: road length or Wardens. */
  | { type: 'AWARD_KEPT'; award: 'road' | 'army'; holder: PlayerId; challenger: PlayerId; count: number }
  | { type: 'PHASE_CHANGED'; phase: PhaseKind }
  | { type: 'TURN_STARTED'; playerId: PlayerId; turn: number }
  | { type: 'GAME_WON'; playerId: PlayerId; victoryPoints: number };

export type GameEventType = GameEvent['type'];

export interface RuleError {
  code: RuleErrorCode;
  message: string;
}

export type RuleErrorCode =
  | 'GAME_OVER'
  | 'BAD_ACTION'
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'INSUFFICIENT_RESOURCES'
  | 'NO_PIECES_LEFT'
  | 'ILLEGAL_LOCATION'
  | 'DEV_CARD_UNAVAILABLE'
  | 'BANK_EMPTY'
  | 'TRADE_INVALID';

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: RuleError };
