import { PlaceRejectReason } from "@sandtide/core-sim";

/** User-facing explanation of a core placement verdict; no rules are evaluated here. */
export function placeRejectReasonText(reason: PlaceRejectReason | null): string | null {
  switch (reason) {
    case null:
    case PlaceRejectReason.None:
      return null;
    case PlaceRejectReason.OutOfBounds:
      return "За пределами острова";
    case PlaceRejectReason.NotBuildable:
      return "Это здание нельзя построить";
    case PlaceRejectReason.NotOnLand:
      return "Нужна суша";
    case PlaceRejectReason.UnevenGround:
      return "Слишком неровный склон для фундамента";
    case PlaceRejectReason.TerrainNotAllowed:
      return "Неподходящий грунт для этого здания";
    case PlaceRejectReason.BuildingOccupied:
      return "Клетка уже занята зданием";
    case PlaceRejectReason.FieldOccupied:
      return "Клетка занята фермерским полем";
    case PlaceRejectReason.RoadOccupied:
      return "Клетка занята дорогой";
    case PlaceRejectReason.AccessOccupied:
      return "Занят проход к зданию";
    case PlaceRejectReason.ObjectInFootprint:
      return "В footprint мешают деревья или камни";
    case PlaceRejectReason.DepositInFootprint:
      return "Залежь должна остаться рядом, а не под зданием";
    case PlaceRejectReason.NoDeposit:
      return "Рядом нет подходящей залежи";
    case PlaceRejectReason.NotNearShore:
      return "Нужно место у берега";
    case PlaceRejectReason.AccessBlocked:
      return "Проход к зданию заблокирован";
    case PlaceRejectReason.NotInWater:
      return "Пирс ставится только в море";
    case PlaceRejectReason.NotEnoughFieldSpace:
      return "Рядом не хватает ровной травы под поля";
    case PlaceRejectReason.AlreadyBuilt:
      return "Такое уникальное здание уже построено";
    case PlaceRejectReason.NotEnoughResources:
      return "Не хватает ресурсов на складе";
    case PlaceRejectReason.UnitInWay:
      return "В footprint стоит юнит";
    default:
      return "Здесь строить нельзя";
  }
}
