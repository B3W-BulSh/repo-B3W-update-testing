using System.ComponentModel.DataAnnotations;

namespace SelfStorageSystem.Contracts.Operations;

public class OperationsPolicyVersionDto
{
    public long Id { get; set; }
    public string PolicyType { get; set; } = null!;
    public string Version { get; set; } = null!;
    public string Content { get; set; } = null!;
    public DateOnly ValidFrom { get; set; }
    public DateOnly? ValidTo { get; set; }
    public long? CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public bool IsActive { get; set; }

    /// <summary>active, scheduled (starts later) or expired. ValidTo is exclusive: the version ends before that day.</summary>
    public string State { get; set; } = null!;

    /// <summary>True when the business logic reads this policy type; other types are stored for reference only.</summary>
    public bool IsApplied { get; set; }
}

public class OperationsCreatePolicyVersionRequest
{
    [Required]
    [MaxLength(40)]
    public string PolicyType { get; set; } = null!;

    [Required]
    [MaxLength(40)]
    public string Version { get; set; } = null!;

    [Required]
    public string Content { get; set; } = null!;

    public DateOnly? ValidFrom { get; set; }

    /// <summary>Not supported: a version runs until the next one replaces it. Sending a value returns 422.</summary>
    public DateOnly? ValidTo { get; set; }
}
