export interface Wishlist {
  id: string
  title: string
  description: string
  is_public: boolean
  owner_id: string
  created_at: string
}
export interface Gift {
  id: string
  wishlist_id: string
  title: string
  price: number | null
  image_url: string
  comments: string
  links: string[]
  created_at: string
}
export type ListInput = Pick<Wishlist, 'title' | 'description' | 'is_public'>
export type GiftInput = Omit<Gift, 'id' | 'wishlist_id' | 'created_at'>
export type Reservation = 'available' | 'mine' | 'taken'
export interface SessionInfo { id: string; name: string }
export interface MyReservation {
  gift_id: string
  gift_title: string
  wishlist_id: string | null
  wishlist_title: string
}
export interface Store {
  session(): Promise<SessionInfo | null>
  login(): Promise<void>
  logout(): Promise<void>
  mine(): Promise<Wishlist[]>
  getList(id: string): Promise<Wishlist | null>
  gifts(id: string): Promise<Gift[]>
  saveList(input: ListInput, id?: string): Promise<Wishlist>
  deleteList(id: string): Promise<void>
  saveGift(listId: string, input: GiftInput, id?: string): Promise<void>
  deleteGift(id: string): Promise<void>
  myReservations(): Promise<MyReservation[]>
  reservations(listId: string): Promise<Record<string, Reservation>>
  reserve(giftId: string): Promise<void>
  cancel(giftId: string): Promise<void>
}
