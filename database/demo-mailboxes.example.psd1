# Template for the demo-day mailboxes. Copy to database/private/demo-mailboxes.psd1 (git-ignored)
# and replace the four addresses with the mailboxes the team uses on demo day.
# Never commit the real file: repo A is public.
# Each address replaces one seeded demo account in GoBox_Demo (see database/README.md).
@{
    CustomerEmail   = 'customer.demo@example.test'   # replaces customer.one@example.test
    StaffHcmEmail   = 'staff.demo@example.test'      # replaces staff.hcm@example.test (HCM-TD)
    ManagerHcmEmail = 'manager.demo@example.test'    # replaces manager.hcm@example.test (HCM-TD)
    BomEmail        = 'bom.demo@example.test'        # replaces operations@example.test
}
