using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

internal static class AccessCredentialRevoker
{
    public static int RevokeActive(RentalAgreement agreement, DateTimeOffset now)
    {
        var revokedCount = 0;
        foreach (var cred in agreement.AccessCredentials)
        {
            if (cred.Status == CredentialStatusConstants.Active)
            {
                cred.Status = CredentialStatusConstants.Revoked;
                cred.RevokedAt = now;
                revokedCount++;
            }
        }
        return revokedCount;
    }

    public static async Task<int> RevokeActiveAsync(
        SelfStorageDbContext db,
        RentalAgreement agreement,
        DateTimeOffset now,
        CancellationToken cancellationToken = default)
    {
        var activeCreds = await db.AccessCredentials
            .Where(c => c.AgreementId == agreement.Id && c.Status == CredentialStatusConstants.Active)
            .ToListAsync(cancellationToken);

        foreach (var cred in activeCreds)
        {
            cred.Status = CredentialStatusConstants.Revoked;
            cred.RevokedAt = now;
        }

        return activeCreds.Count;
    }
}
