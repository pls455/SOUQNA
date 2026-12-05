import json,re
d=json.load(open('/tmp/ctxedges.json'));E=d['edges'];order=d['order']
G=[('ui',r'^(showToast|pushAudit|signOut|openProduct|openStore|startCheckoutForStore|openOrderTracking|refreshNotifications|markNotificationRead|setNotificationPref|recordAdEvent|revalidateCart|dismissCartNotices)$'),
('buyer',r'^(toggleFavorite|toggleFollowStore|toggleCompare|clearCompare|addSearchHistory|clearSearchHistory|stockLimitFor|addToCart|updateCartQty|removeCartItem|toggleBuyerSignIn|addBuyerAddress|removeBuyerAddress|resetDemoData|placeOrder|cancelOrderAsBuyer|submitStoreRating|addProductReview|reportReview)$'),
('stores',r'^(submitStoreApplication|reviewStoreApplication|updateStoreStatus|toggleStoreVerification|updateStoreSettings|toggleStoreFeatured|addProduct|updateProduct|duplicateProduct|deleteProduct|updateOrderStatus|updateOrderInternalNote|replyToReview)$'),
('plans',r'^(upgradeStorePlan|requestPlanUpgrade|schedulePlanChange|adminActivatePlanPayment|adminGrantStorePlan|updatePlan)$'),
('staff',r'^(reloadTeam|inviteStaff|toggleStaffActive|updateStaffPermissions|removeStaff)$'),
('admin',r'^(addCategory|deleteCategory|moveCategory|toggleCategoryActive|renameCategoryPersist|renameCategory|toggleCouponActive|addCoupon|saveStoreCoupon|deleteStoreCoupon|refreshCoupons|resolveReport|replyProblemReport|resolveProblemReport|updateComplaintStatus|toggleUserStatus|updatePlatformSettings)$')]
g={}
for n in order:
    m=[k for k,r in G if re.match(r,n)]
    if len(m)!=1: print('UNASSIGNED',n,m)
    else: g[n]=m[0]
import collections
ge=collections.defaultdict(set)
for a,bs in E.items():
    for b in bs:
        if a in g and b in g and g[a]!=g[b]: ge[g[a]].add(g[b])
print({k:sorted(v) for k,v in ge.items()})
json.dump(g,open('/tmp/ctxgroups.json','w'))
