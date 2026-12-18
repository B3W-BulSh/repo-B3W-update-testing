using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Domain.Constants;

namespace SelfStorageSystem.Controllers;

[ApiController]
[Route("api/customer/payments")]
public class CustomerPaymentsController : ControllerBase
{
    private readonly ICustomerPaymentService _paymentService;

    public CustomerPaymentsController(ICustomerPaymentService paymentService)
    {
        _paymentService = paymentService;
    }

    /// <summary>
    /// Creates checkout payment information and dynamic VietQR details processed via SePay.
    /// </summary>
    [HttpPost("create-checkout")]
    [Authorize(Roles = RoleConstants.Customer)]
    [ProducesResponseType(typeof(ApiResponse<CheckoutResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateCheckout(
        [FromBody] CreateCheckoutRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId))
        {
            return Unauthorized(ApiResponse.Fail("Cannot identify customer identity from token."));
        }

        var response = await _paymentService.CreateCheckoutAsync(customerId, request, cancellationToken);
        return Ok(ApiResponse<CheckoutResponse>.Ok(response, "Checkout payment request initialized successfully."));
    }

    /// <summary>
    /// Retrieves payment history and receipts for current authenticated customer.
    /// </summary>
    [HttpGet("my-history")]
    [Authorize(Roles = RoleConstants.Customer)]
    [ProducesResponseType(typeof(ApiResponse<List<PaymentHistoryDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyPaymentHistory(CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId))
        {
            return Unauthorized(ApiResponse.Fail("Cannot identify customer identity from token."));
        }

        var history = await _paymentService.GetMyPaymentHistoryAsync(customerId, cancellationToken);
        return Ok(ApiResponse<List<PaymentHistoryDto>>.Ok(history, "Retrieved payment history successfully."));
    }

    [HttpGet("unpaid-invoices")]
    [Authorize(Roles = RoleConstants.Customer)]
    [ProducesResponseType(typeof(ApiResponse<List<UnpaidInvoiceDto>>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyUnpaidInvoices(CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId))
        {
            return Unauthorized(ApiResponse.Fail("Cannot identify customer identity from token."));
        }

        var invoices = await _paymentService.GetMyUnpaidInvoicesAsync(customerId, cancellationToken);
        return Ok(ApiResponse<List<UnpaidInvoiceDto>>.Ok(invoices, "Retrieved unpaid invoices successfully."));
    }

    private bool TryGetCustomerId(out long customerId)
    {
        customerId = 0;
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return !string.IsNullOrEmpty(userIdClaim) && long.TryParse(userIdClaim, out customerId);
    }
}
