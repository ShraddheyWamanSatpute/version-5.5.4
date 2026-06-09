type AnyFn = (...args: any[]) => any

export declare const createNotificationInDb: AnyFn
export declare const fetchNotificationsFromDb: AnyFn
export declare const fetchFilteredNotificationsFromDb: AnyFn
export declare const markNotificationAsReadInDb: AnyFn
export declare const markAllNotificationsAsReadInDb: AnyFn
export declare const deleteNotificationFromDb: AnyFn
export declare const deleteAllNotificationsFromDb: AnyFn
export declare const fetchNotificationSettingsFromDb: AnyFn
export declare const saveNotificationSettingsToDb: AnyFn
export declare const markNotificationAsReadForUserInDb: AnyFn
export declare const getUnreadCountForUserFromDb: AnyFn
export declare const getUserNotificationHistoryFromDb: AnyFn
export declare const getUnreadNotificationCountFromDb: AnyFn
export declare const cleanupOldNotificationsFromDb: AnyFn
