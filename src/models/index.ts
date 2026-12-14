import { Account } from './accounts/account.model';
import { Session } from './accounts/session.model';
import { LoginAttempt } from './accounts/login-attempt.model';
import { Center } from './centers/center.model';
import { RegistrationPoint } from './centers/registration-point.model';
import { Category } from './beneficiaries/category.model';
import { Beneficiary } from './beneficiaries/beneficiary.model';
import { Project } from './programs/project.model';
import { Activity } from './programs/activity.model';
import { Donor } from './finance/donor.model';
import { Resource } from './finance/resource.model';
import { Funding } from './finance/funding-commitment.model';
import { Receipt } from './finance/receipt.model';
import { FinancialRequest } from './finance/financial-request.model';
import { Expense } from './finance/expense.model';
import { Balance } from './finance/resource-balance.model';
import { OutflowReference } from './finance/outflow-reference.model';
import { Enrollment } from './assistance/enrollment.model';
import { ExceptionReview } from './assistance/exception-review.model';
import { Delivery } from './assistance/delivery.model';
import { Employment } from './assistance/employment.model';
import { AuditEvent } from './audit/audit-event.model';

export {
  Account, Session, LoginAttempt,
  Center, RegistrationPoint,
  Category, Beneficiary,
  Project, Activity,
  Donor, Resource, Funding, Receipt, FinancialRequest, Expense, Balance, OutflowReference,
  Enrollment, ExceptionReview, Delivery, Employment,
  AuditEvent,
};

export const collections = [
  Center, RegistrationPoint, Account, Session, LoginAttempt, Category, Beneficiary, Donor, Resource,
  Project, Activity, Funding, Receipt, FinancialRequest, Expense, Balance, Enrollment, ExceptionReview,
  Delivery, Employment, AuditEvent, OutflowReference,
] as const;
